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
const encode = id => Array.from(id, c => c.codePointAt(0).toString(16)).join('-');
const oldKey = (device, id) => 'd-' + encode(device) + '--p-' + encode(id);
const key = oldKey(deviceId, profileId);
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
    if (search === '?full=1') {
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

test('两代旧库失败时，明确保存仅写新库；再打开仍可按完整身份读回', async () => {
  const f = fixture();
  f.failures.set(old, new TypeError('Failed to fetch'));
  f.failures.set(v2, 500);
  const oldBytes = Buffer.from(key);
  assert.equal(oldBytes.length, 262);
  assert.equal(oldBytes[oldBytes.length & 0xff], 99);
  await assert.rejects(f.client.getRecipe(profile), hasCode('recipe_store_unavailable'));
  assert.deepEqual(await f.client.listRecipes(), []);
  assert.equal(f.client.recipeListStatus, 'partial');
  assert.deepEqual(writes(f), []);
  await f.client.saveRecipe(profile, config);
  const [path] = f.store.keys();
  assert.match(path, /\/thiscup-crystal-recipes-v3\/d-[0-9a-f]{16}-p-[0-9a-f]{16}$/);
  assert.equal(Buffer.byteLength(path.split('/').at(-1)), 37);
  assert.deepEqual(writes(f), [{method:'POST', path}]);
  assert.deepEqual(await f.client.getRecipe(profile), config);
  assert.equal((await f.client.listRecipes())[0].title, profile.profile.title);
  assert.equal(f.client.recipeListStatus, 'partial');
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

test('任一旧库仍可读时按设备与曲线取回，保留未关联旧格式为手动借用', async () => {
  for (const working of [old, v2]) {
    const f = fixture();
    f.failures.set(working === old ? v2 : old, 500);
    f.failures.set(current, 500);
    f.store.set(working + '/' + key, record);
    f.store.set(working + '/p-' + encode(profileId), {...record, schemaVersion:3, deviceId:undefined});
    f.store.set(mapKey, {oldTitle:{title:'更早的标题键', config}});
    f.store.set(working + '/' + oldKey('other', profileId), {...record, deviceId:'other'});
    assert.deepEqual(await f.client.getRecipe(profile), config);
    const list = await f.client.listRecipes();
    assert.equal(list.length, 3);
    assert.equal(list.filter(r => r.legacy).length, 2);
    assert.equal(f.client.recipeListStatus, 'partial');
    assert.deepEqual(writes(f), []);
  }
});

test('相同曲线和磨豆机去重，优先取更新的命名空间，旧记录原样保留', async () => {
  const f = fixture();
  f.store.set(old + '/' + key, {...record, config:{...config, grindSize:400}});
  f.store.set(v2 + '/' + key, {...record, config:{...config, grindSize:500}});
  assert.equal((await f.client.getRecipe(profile)).grindSize, 500);
  assert.equal((await f.client.listRecipes()).length, 1);
  assert.equal(f.client.recipeListStatus, 'complete');
  await f.client.saveRecipe(profile, config);
  const list = await f.client.listRecipes();
  assert.deepEqual(list.map(r => r.config), [config]);
  assert.deepEqual(await f.client.getRecipe(profile), config);
  assert.equal(f.store.get(v2 + '/' + key).config.grindSize, 500);
  assert.equal(f.store.get(old + '/' + key).config.grindSize, 400);
  assert.equal(writes(f).length, 1);
});

test('损坏新记录不会覆盖同名旧记录；实际设备或曲线身份冲突拒绝保存', async () => {
  for (const changed of [{deviceId:'other'}, {profileId:'other'}, {schemaVersion:5}]) {
    const f = fixture();
    await f.client.saveRecipe(profile, config);
    const [path] = f.store.keys();
    const conflicting = {...record, ...changed};
    f.store.set(path, conflicting);
    f.store.set(v2 + '/' + key, {...record, config:{...config, grindSize:550}});
    assert.equal((await f.client.getRecipe(profile)).grindSize, 550);
    assert.deepEqual((await f.client.listRecipes()).map(r => r.config.grindSize), [550]);
    assert.equal(f.client.recipeListStatus, 'partial');
    await assert.rejects(f.client.saveRecipe(profile, config), hasCode('recipe_identity_conflict'));
    assert.equal(writes(f).length, 1);
    assert.equal(f.store.get(path), conflicting);
  }
});

test('新库不可读或返回非 JSON 时，禁止覆写；全部不可读与确认空库可区分', async () => {
  const f = fixture();
  assert.equal(await f.client.getRecipe(profile), null);
  assert.deepEqual(await f.client.listRecipes(), []);
  assert.equal(f.client.recipeListStatus, 'complete');
  f.failures.set(current, 500);
  await assert.rejects(f.client.saveRecipe(profile, config), hasCode('recipe_store_unavailable'));
  for (const source of [old, v2, mapKey]) f.failures.set(source, 503);
  await assert.rejects(f.client.listRecipes(), hasCode('recipe_store_unavailable'));
  assert.equal(f.client.recipeListStatus, 'unavailable');
  f.failures.clear();
  const currentRead = f.requests.find(({path}) => path.startsWith(current + '/'));
  f.store.set(currentRead.path, () => new Response('broken JSON'));
  await assert.rejects(f.client.getRecipe(profile), hasCode('recipe_store_unavailable'));
  await assert.rejects(f.client.saveRecipe(profile, config), hasCode('recipe_store_unavailable'));
  assert.deepEqual(writes(f), []);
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

test('较新记录的参数残缺时，读取与列表都保留完整的旧副本', async () => {
  const f = fixture();
  await f.client.saveRecipe(profile, config);
  const [path] = f.store.keys();
  f.store.set(path, {...record, config:{}});
  f.store.set(old + '/' + key, {...record, config:{...config, grindSize:600}});
  assert.equal((await f.client.getRecipe(profile)).grindSize, 600);
  assert.deepEqual((await f.client.listRecipes()).map(r => r.config.grindSize), [600]);
  assert.equal(f.client.recipeListStatus, 'partial');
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
