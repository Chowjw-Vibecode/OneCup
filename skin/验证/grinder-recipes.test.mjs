import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGrinderClient} from '../grinder.js';

const mapKey = '/store/thiscup/crystalRecipes';
const old = '/store/thiscup-crystal-recipes';
const v2 = old + '-v2', current = old + '-v3';
const deviceId = 'plugin:thiscup-crystal.reaplugin:crystal:CRYSTAL01';
const profileId = 'dcf654f5-be35-49bb-852e-47bc16e63db9';
const config = {grindSize:640, motorRpm:1000, feedRpm:30, bootMode:'smart'};
const profile = {profileId, profile:{title:'日常方案'}};
const record = {schemaVersion:4, deviceId, profileId, config, title:profile.profile.title};
const pathV3 = current + '/d-66793583b229da75-p-bd1e4a694fd5511c';
const hasCode = code => error => error?.code === code;

function fixture() {
  const requests = [], store = new Map(), failures = new Map();
  const env = {deviceId};
  async function fetchImpl(url, {method, body}) {
    const {pathname, search} = new URL(url);
    const path = pathname.slice('/api/v1'.length);
    requests.push({method, path});
    if (path.startsWith('/plugins/')) {
      assert.equal(method, 'GET');
      return Response.json({deviceId:env.deviceId, state:'idle', connected:true, busy:false, multiDevice:true});
    }
    const namespace = path === mapKey ? path : path.split('/').slice(0, 3).join('/');
    if (failures.has(namespace)) {
      const failure = failures.get(namespace);
      if (failure instanceof Error) throw failure;
      return Response.json({error:'Storage unavailable'}, {status:failure});
    }
    if (env.legacy && namespace !== current) {
      return Response.json(search || path === mapKey ? {oldRecord:record} : record);
    }
    if (search === '?full=1') {
      if (env.full) return env.full();
      assert.equal(method, 'GET');
      const prefix = path + '/';
      return Response.json(Object.fromEntries([...store].filter(([k]) => k.startsWith(prefix))
        .map(([k, v]) => [k.slice(prefix.length), v])));
    }
    if (method === 'POST') {
      assert.equal(namespace, current);
      assert(Buffer.byteLength(path.split('/').at(-1)) <= 255);
      store.set(path, JSON.parse(body));
      env.afterWrite?.(path);
    } else {
      assert.equal(method, 'GET');
    }
    const value = store.get(path);
    if (typeof value === 'function') return value();
    return Response.json(value ?? null);
  }
  const client = createGrinderClient({baseUrl:'http://fixture.invalid', fetchImpl});
  return {client, requests, failures, store, env};
}
const writes = f => f.requests.filter(({method}) => method !== 'GET');

function assertOnlyV3(f) {
  const paths = f.requests.map(r => r.path).filter(p => p.startsWith('/store/'));
  assert(paths.length > 0);
  assert.deepEqual(paths.filter(p => p !== current && !p.startsWith(current + '/')), []);
}

test('旧库均返回 500 时，未保存的曲线返回 null，空列表完整，保存和读回只访问 v3', async () => {
  const f = fixture();
  for (const source of [old, v2, mapKey]) f.failures.set(source, 500);
  assert.equal(await f.client.getRecipe(profile), null);
  assert.deepEqual(await f.client.listRecipes(), []);
  assert.equal(f.client.recipeListStatus, 'complete');
  assert.deepEqual(f.requests.filter(r => r.path.startsWith('/store/')), [
    {method:'GET', path:pathV3}, {method:'GET', path:current}
  ]);
  await f.client.saveRecipe(profile, config);
  assert.equal(Buffer.byteLength(pathV3.split('/').at(-1)), 37);
  assert.deepEqual(writes(f), [{method:'POST', path:pathV3}]);
  assert.deepEqual(await f.client.getRecipe(profile), config);
  assert.deepEqual((await f.client.listRecipes()).map(r => r.title), [record.title]);
  assert.equal(f.client.recipeListStatus, 'complete');
  assertOnlyV3(f);
});

test('长 Unicode 身份在普通 HTTP 无 WebCrypto 的环境中可区分并读回', async t => {
  const crypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', {value:undefined, configurable:true});
  t.after(() => crypto ? Object.defineProperty(globalThis, 'crypto', crypto) : delete globalThis.crypto);
  const f = fixture();
  f.env.deviceId = '磨豆机/☕'.repeat(100);
  const long = '咖啡☕/'.repeat(260);
  const a = {...profile, profileId:long + 'A'};
  const b = {...profile, profileId:long + 'B'};
  await f.client.saveRecipe(a, config);
  await f.client.saveRecipe(b, {...config, grindSize:750});
  assert.equal(f.store.size, 2);
  assert([...f.store.keys()].every(path => Buffer.byteLength(path.split('/').at(-1)) === 37));
  assert.deepEqual(await f.client.getRecipe(a), config);
  assert.equal((await f.client.getRecipe(b)).grindSize, 750);
  assert.equal((await f.client.listRecipes()).length, 2);
  assert.equal(f.client.recipeListStatus, 'complete');
});

test('旧库即使能返回完整方案，也不读取、不迁移、不借用', async () => {
  const f = fixture();
  f.env.legacy = true;
  assert.equal(await f.client.getRecipe(profile), null);
  assert.deepEqual(await f.client.listRecipes(), []);
  assert.equal(f.client.recipeListStatus, 'complete');
  assert.deepEqual(writes(f), []);
  assertOnlyV3(f);
});

test('v3 设备、曲线或格式冲突时拒绝读取和覆盖，列表标为不完整', async () => {
  for (const changed of [{deviceId:'other'}, {profileId:'other'}, {schemaVersion:3}]) {
    const f = fixture();
    const conflicting = {...record, ...changed};
    f.store.set(pathV3, conflicting);
    await assert.rejects(f.client.getRecipe(profile), hasCode('recipe_store_unavailable'));
    assert.deepEqual(await f.client.listRecipes(), []);
    assert.equal(f.client.recipeListStatus, 'partial');
    await assert.rejects(f.client.saveRecipe(profile, config), hasCode('recipe_identity_conflict'));
    assert.deepEqual(writes(f), []);
    assert.equal(f.store.get(pathV3), conflicting);
    assertOnlyV3(f);
  }
});

test('v3 故障不会回退、误报空库或自动写入，恢复后可正常读取', async () => {
  const f = fixture();
  f.env.legacy = true;
  for (const error of [500, new TypeError('Failed to fetch')]) {
    f.failures.set(current, error);
    await assert.rejects(f.client.getRecipe(profile), hasCode('recipe_store_unavailable'));
    await assert.rejects(f.client.listRecipes(), hasCode('recipe_store_unavailable'));
    assert.equal(f.client.recipeListStatus, 'unavailable');
    await assert.rejects(f.client.saveRecipe(profile, config), hasCode('recipe_store_unavailable'));
  }
  f.failures.clear();
  f.store.set(pathV3, record);
  assert.deepEqual(await f.client.getRecipe(profile), config);
  assert.equal((await f.client.listRecipes()).length, 1);
  assert.equal(f.client.recipeListStatus, 'complete');
  assert.deepEqual(writes(f), []);
  assertOnlyV3(f);
});

test('v3 单条非 JSON、列表非 JSON 或结构错误均明确报错', async () => {
  const f = fixture();
  f.store.set(pathV3, () => new Response('broken JSON'));
  await assert.rejects(f.client.getRecipe(profile), hasCode('recipe_store_unavailable'));
  await assert.rejects(f.client.saveRecipe(profile, config), hasCode('recipe_store_unavailable'));
  for (const body of ['broken JSON', 'null', '[]', 'false']) {
    f.env.full = () => new Response(body);
    await assert.rejects(f.client.listRecipes(), hasCode('recipe_store_unavailable'));
    assert.equal(f.client.recipeListStatus, 'unavailable');
  }
  assert.deepEqual(writes(f), []);
  assertOnlyV3(f);
});

test('换机后不能交付旧机方案或在旧设备身份下发送保存', async () => {
  const f = fixture();
  await f.client.getRecipe(profile);
  const path = f.requests.find(({path}) => path.startsWith(current + '/')).path;
  f.store.set(path, () => {
    f.env.deviceId = 'B';
    return Response.json(record);
  });
  await assert.rejects(f.client.getRecipe(profile), hasCode('device_changed'));
  f.env.deviceId = deviceId;
  await f.client.getState();
  await assert.rejects(f.client.saveRecipe(profile, config), hasCode('device_changed'));
  assert.deepEqual(writes(f), []);
});

test('用户已切换曲线时保存前的最后检查可中止写入', async () => {
  const f = fixture();
  await assert.rejects(f.client.saveRecipe(profile, config, {beforeSend() {
    throw Error('曲线已切换');
  }}), /曲线已切换/);
  assert.deepEqual(writes(f), []);
});

test('v3 坏记录不当作未保存，列表仅显示其余有效方案并提示异常', async () => {
  const f = fixture();
  await f.client.saveRecipe({...profile, profileId:'other'}, {...config, grindSize:600});
  for (const invalid of [{config:{}}, {title:''}, {config:{...config, grindSize:0}}]) {
    f.store.set(pathV3, {...record, ...invalid});
    await assert.rejects(f.client.getRecipe(profile), hasCode('recipe_store_unavailable'));
    assert.deepEqual((await f.client.listRecipes()).map(r => r.config.grindSize), [600]);
    assert.equal(f.client.recipeListStatus, 'partial');
  }
  f.store.delete(pathV3);
  assert.equal(await f.client.getRecipe(profile), null);
  assert.equal((await f.client.listRecipes()).length, 1);
  assert.equal(f.client.recipeListStatus, 'complete');
  assertOnlyV3(f);
});

test('同一曲线在两台磨豆机分开保存；列表只呈现当前选择设备', async () => {
  const f = fixture();
  await f.client.saveRecipe(profile, config);
  f.env.deviceId = 'second';
  await f.client.getState();
  assert.equal(await f.client.getRecipe(profile), null);
  await f.client.saveRecipe(profile, {...config, grindSize:420});
  assert.deepEqual((await f.client.listRecipes()).map(r => r.config.grindSize), [420]);
  assert.equal(f.client.recipeListStatus, 'complete');
  f.env.deviceId = deviceId;
  await f.client.getState();
  assert.deepEqual((await f.client.listRecipes()).map(r => r.config.grindSize), [640]);
  assert.deepEqual(await f.client.getRecipe(profile), config);
  assert.equal(f.store.size, 2);
});

test('保存回执成功但读回值不同，只报告未确认且不会自动重写', async () => {
  const f = fixture();
  f.env.afterWrite = path => {
    const written = f.store.get(path);
    f.store.set(path, {...written, config:{...written.config, grindSize:580}});
  };
  await assert.rejects(f.client.saveRecipe(profile, config), hasCode('recipe_unconfirmed'));
  assert.equal(writes(f).length, 1);
});
