import {registerWaterStatus,updateWaterStatus} from "./water-status.js?v=0.2.51";
import {mountProfileLibrary,libraryHistoryIdentity} from "./profile-library.js?v=0.2.51";
import {isPreparation,isProfileSample,shotMeasurements,collapseProgress} from "./brew-timeline.js?v=0.2.51";
import {stageLabel} from "./stage-labels.js?v=0.2.51";
import {pendingInventoryIds,pendingInventoryCursor,rememberInventoryAttempt,rememberInventoryShot,forgetInventoryShot} from "./inventory-pending.js?v=0.2.51";
import {consumeSavedShot} from "./shot-inventory.js?v=0.2.51";
import {telemetryPath} from "./chart-path.js?v=0.2.51";
import {setGroupHeadHint} from "./ghc-icons.js?v=0.2.51";
import {mountProfileIntro} from "./profile-intro.js?v=0.2.51";
import {mountOnlineProfiles} from "./online-profiles.js?v=0.2.51";
import {mountCeramic} from "./ceramic-ui.js?v=0.2.51";
import {paintGauge,gaugeSpec} from "./instruments.js?v=0.2.51";
import { DecaidClient, selectedProfileContext, profileExecutionKey, resolveProfileIdentity, rebaseWorkflowDraft } from "./client.js?v=0.2.51";
import { createDisplayManager, DEFAULT_DISPLAY_PREFERENCES } from "./display.js?v=0.2.51";
import {copyPairingPublicKey,preparePairedInstall,readPairedReceipt} from "./update-pairing.js?v=0.2.51";
import { createSkinUpdater } from "./update.js?v=0.2.51";
import {createCupReporter,beanSnapshot,machineIdentity} from './cup-telemetry.js?v=0.2.51';
import { createUsageReporter, isUsageEnvironment } from "./usage.js?v=0.2.51";
import { observeScrollFade, updateScrollFade } from "./scroll-fade.js?v=0.2.51";

const $ = (id) => document.getElementById(id);
const clone = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));
const num = (v) =>
  v === null || v === undefined || v === "" || !Number.isFinite(Number(v))
    ? null
    : Number(v);
const fmt = (v, digits = 1) =>
  num(v) === null
    ? "—"
    : Number(v)
        .toFixed(digits)
        .replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1");
const escapeHTML = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const enc = encodeURIComponent;
const store = {
  get(k, fallback) {
    try {
      return localStorage.getItem(`thiscup.${k}`) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(`thiscup.${k}`, v);
    } catch {
      queueMicrotask(() => toast(t("preferencesNotSaved"), true));
    }
  },
};
const query = new URLSearchParams(location.search);
const DEFAULT_BASE = `http://${location.hostname || "127.0.0.1"}:8080`;
let client;
let displayManager;
let usageReporter;
let cupReporter;
let runTelemetryMetadata=null,runTelemetryBean=null;
let telemetryFinishedMarker=null;
let runTelemetryIdentity=null;
let runTelemetryShotId=null;
let cupPersistenceWarningAt=0;
let skinUpdater;
registerWaterStatus();

const SKIN_VERSION = "0.2.51";
const s = {
  language: store.get("language", "zh"),
  theme: store.get("theme", "light"),
  baseUrl: query.get("api") || store.get("baseUrl", DEFAULT_BASE),
  workflow: null,
  draft: null,
  profiles: [],
  favorites: [],
  history: [],
  selectedProfile: null,
  profileIdentity: null,
  selectedShot: null,
  lastShot: null,
  info: null,
  devices: [],
  connection: {
    connected: false,
    machineConnected: false,
    scaleConnected: false,
    stale: true,
  },
  snapshot: {},
  mode: "prepare",
  busy: false,
  stopPending: false,
  stopAwaiting: false,
  awaiting: null,
  trace: [],
  runWorkflow: null,
  runId: null,
  runOrigin: null,
  lastMachineTime: null,
  stopWeight: null,
  firstConnection: true,
  selectedKey: null,
  keyText: "",
  keyFresh: true,
  modal: null,
  focusBefore: null,
  chartPoints: [],
  chartBox: null,
  historySequence: 0,
  connectSequence: 0,
  error: "",
  favoriteOnly: false,
};
const strings = {
  zh: {
    brand: "这一杯",
    history: "历史",
    shotHistory: "历史记录",
    currentRecipe: "当前方案",
    chooseProfile: "换方案 ↗",
    dose: "粉量",
    yieldTarget: "目标出液",
    temperature: "冲煮温度",
    temperatureShort: "温度",
    applyDraft: "确认调整",
    discard: "恢复原值",
    saveAs: "另存方案",
    profileDetails: "曲线详情",
    lastShot: "上一杯",
    noHistory: "暂无记录",
    liveWeight: "实时杯重",
    pressure: "压力",
    machineFlow: "机器流量",
    scaleFlow: "杯中流速",
    liveTemperature: "实时温度",
    profileOverview: "方案预览",
    waitingData: "等待设备数据",
    tare: "秤清零",
    flush: "冲洗",
    steam: "蒸汽",
    hotwater: "热水",
    addHotWater: "加热水",
    waterTemperature: "水温",
    waterAmount: "出水量",
    moreSettings: "更多设置",
    applyHotWater: "应用参数",
    startHotWater: "开始加热水",
    hotWaterByWeight: "按杯重停止 · 开始时自动清零",
    hotWaterByVolume: "按机器计量",
    hotWaterPhysicalStart: "应用后，按冲煮头热水键开始。",
    hotWaterApplied: "热水参数已应用并读回",
    hotWaterModeChanged: "计量方式已更新，请确认出水量后再应用。",
    wake: "唤醒",
    sleep: "休眠",
    start: "开始萃取",
    stop: "停止",
    chooseProfileTitle: "换个方案",
    previewHint: "先看一眼，再应用",
    back: "返回",
    applyProfile: "应用此方案",
    draftOnly: "只修改草稿",
    clear: "清空",
    cancel: "取消",
    done: "完成",
    refresh: "刷新",
    save: "保存",
    profileName: "方案名称",
    settings: "设置",
    settingOn: "已开启",
    settingOff: "已关闭",
    currentSkinVersion: "当前版本",
    updateTitle: "自动更新皮肤",
    updateHelp: "默认关闭。开启后每小时检查，空闲且无未保存修改时安装。配对助手仅支持正式版之间的升级。也可随时点「检查更新」。更新保留方案、豆仓、记录和偏好。",
    usageTitle: "分享制作数据",
    usageHelp: "默认关闭，关闭不影响任何功能。开启后，每做完一杯，以及每次保存评价时，会把这一杯的数据发送给 OneCup 作者，用于统计和曲线研究；另外每周登记一次安装编号和版本。",
    usageWhat: "发送内容：配方与萃取曲线、粉量液重、豆子资料、口感评分与笔记、机型与软件版本、时区，以及由序列号生成的固定机器编号和随机安装编号。请勿在笔记中填写个人信息。",
    usageWhere: "发送到：stats.zhouchenxing.com（作者自管服务器）。服务器同时记录 IP 地址和据此估算的省市。每条数据保存 12 个月，到期自动删除。",
    usageOff: "可随时关闭。关闭后不再发送，本机尚未发出的数据会删除；已发送的数据会在服务器上保存到期满。",
    usageUnsaved: "此选择未能保存。请在平板的 Decaid 中打开 OneCup 后重试。",
    chinaMirrorTitle: "China 镜像服务器",
    chinaMirrorHelp: "默认开启，优先使用 Gitee 国内镜像，连接失败时自动改用 GitHub。",
    chinaMirrorUnsaved: "此线路选择未能保存，请检查本地存储。",
    updatePair: "复制配对公钥",
    updatePairHint: "将公钥粘贴到 Decaid → 插件 → OneCup 更新助手的设置中，保存后即可配对。",
    updatePairCopyFailed: "公钥复制失败，请在平板上的 OneCup 中重试。",
    updatePairRequired: "新版可用。请用 Decaid 安装 OneCup 更新助手，批准扩展管理，再复制配对公钥到助手设置。",
    updateCheck: "检查更新",
    updateAvailable: "发现新版本，等待空闲且没有未保存修改时更新",
    updateAvailableOff: "发现新版本，开启自动更新后可安装",
    updateDisabled: "已关闭自动更新",
    updateWaiting: "等待空闲，并保留未保存的修改",
    updateScheduled: "等待下次定时检查，也可点「检查更新」",
    updateStableRequired: "更新助手仅支持正式版之间的升级。请在 Decaid 手动安装正式版。",
    updateMissing: "安装结果待核实。请在 Decaid 核对，确认没有安装任务后，关闭自动更新即可手动解除等待。",
    updateLegacyBusy: "旧助手有另一笔安装待核实，本次未安装。请在 Decaid 核对。若确认没有安装任务，关闭自动更新后可解除等待。",
    updateLegacyVerify: "请先在 Decaid 核实没有进行中的安装。解除等待后自动更新保持关闭。",
    updateLegacyRelease: "已确认无安装任务，解除等待",
    updateLegacyFailed: "未能确认原设备的版本和任务状态，请核对后重试。",
    updateLegacyStatus: "旧助手有安装待核实，请查看设置中的自动更新",
    updateChecking: "正在检查新版本…",
    updateInstalling: "正在更新皮肤，请稍候；停止机器仍可使用",
    updateConfirming: "安装结果待核实，正在读取版本；请勿重复安装",
    updateReload: "新版已安装，等待空闲后刷新；关闭自动更新时不会自动刷新",
    updateCurrent: "当前没有适用的新版本",
    updateError: "本次更新未完成，当前页面保留，稍后再检查",
    updateUnsupported: "当前 Decaid 不支持或不允许自动安装，请在 Decaid 中手动安装皮肤。",
    updateStorageError: "存储不可用，不会开始新的自动安装。请恢复本地存储，重新打开页面后再次设置。",
    updatePreferenceUnsaved: "此开关选择未能保存，仅当前页面有效；恢复存储后需重新打开页面并再次设置。",
    language: "语言",
    appearance: "外观",
    toggleTheme: "浅色 / 深色",
    serverAddress: "Decaid 地址",
    nativeSettings: "Decaid 设置 ↗",
    returnDashboard: "返回 Decaid 主界面",
    connect: "连接",
    connecting: "正在连接",
    connected: "已连接",
    disconnected: "连接中断",
    stale: "数据已过期",
    ready: "准备这一杯",
    running: "正在萃取",
    finished: "这一杯，完成",
    heating: "正在预热",
    machineSleeping: "机器休眠中",
    unknownState: "等待机器状态",
    applied: "已应用 · Decaid 已读回",
    saved: "方案已保存",
    dirty: "有未应用的调整",
    unchanged: "当前参数",
    readOnly: "运行中 · 参数只读",
    connectionLost: "连接中断，保留最后读数。请在机器端确认运行状态。",
    machineOffline: "咖啡机尚未连接，操作暂不可用。",
    scaleOffline: "秤未连接",
    scale: "蓝牙秤",
    grinder: "小方",
    target: "目标",
    ratio: "粉液比",
    stopReading: "停泵时",
    settledNotConfirmed: "余滴中 · 最终杯重未确认",
    liveTrace: "本杯实测",
    lastTrace: "上一杯实测",
    planned: "设定预览 · 阶段时长为上限，可能提前切段",
    recordedTrace: "本页接收的实时记录",
    profileSearch: "搜索方案",
    current: "当前",
    noProfiles: "没有匹配的方案",
    choosePreview: "选择左侧方案查看",
    profileNoLongerAvailable: "刚选的方案已被移除或隐藏，请重新选择。",
    steps: "段",
    coffeeSensor: "咖啡探头",
    waterSensor: "水温探头",
    pressureMode: "压力控制",
    flowMode: "流量控制",
    maxTime: "最长",
    exitWeight: "累计杯重",
    limit: "上限",
    notes: "原方案说明",
    waitingConfirm: "请求已发送，等待机器状态",
    acceptedStop: "停止请求已发送，等待机器停机",
    startFailed: "机器未进入萃取，请检查机器状态或冲煮头按键",
    busy: "正在处理",
    notReady: "机器尚未就绪",
    applyBeforeStart: "请先应用或还原本杯调整",
    error: "操作失败",
    loadError: "读取失败",
    retry: "重试",
    nameRequired: "请输入方案名称",
    duplicateName: "此名称已存在，请换个名称",
    newProfile: "副本",
    historyLoad: "正在读取历史",
    historySelect: "选择一杯查看记录",
    noMeasurements: "此记录没有测量数据",
    doseActual: "粉量",
    yieldActual: "记录杯重",
    duration: "记录时长",
    rating: "口感评分",
    ratingUnset: "未评分",
    tastingNotes: "这杯喝起来怎么样？",
    saveRating: "保存评价",
    ratingSaved: "评价已保存",
    score: "分",
    allProfiles: "全部方案",
    favorites: "常用方案",
    favorite: "收藏",
    unfavorite: "取消收藏",
    favoriteSaved: "常用方案已更新",
    noFavorites: "还没有常用方案，选中方案后点星标收藏",
    requestFailed: "请求失败，请重试",
    scaleTared: "清零指令已发送",
    partialReadback: "读回值与请求不同，草稿已保留。请先重新读取，再调整。",
    integerOnly: "请输入整数",
    invalidValue: "请输入范围内的数值",
    range: "范围",
    settingsSaved: "设置已读回",
    workflowChanged: "机器上的配方已改变，请重新检查草稿",
    noConnection: "尚未连接 Decaid",
    version: "Decaid 版本",
    auxSettings: "冲洗、蒸汽与热水",
    durationSetting: "时长",
    flowSetting: "流量",
    volumeSetting: "水量",
    steamOff: "蒸汽加热关闭",
    steamTemperature: "蒸汽温度",
    stopAtTemp: "自动停止温度",
    finishedDetails: "查看本杯",
    compare: "与上一杯对照",
    clearCompare: "取消对照",
    compareCaption: "实线：选中记录 · 虚线：上一条记录",
    noCompare: "没有可对照的上一条记录",
    review: "查看",
    device: "设备",
    scan: "扫描",
    disconnect: "断开",
    scaleDialog: "连接蓝牙秤",
    scaleChoose: "选择已发现的秤",
    scaleConnecting: "正在连接秤",
    scaleDisconnecting: "正在断开秤",
    scanDone: "扫描请求已发送",
    noScale: "尚未发现蓝牙秤",
    scaleReady: "秤已连接",
    loading: "正在读取",
    auxOnly: "应用辅助参数",
    deviceControls: "设备",
    scaleSleep: "秤休眠",
    scaleWake: "秤唤醒",
    unknown: "未知",
    noProfile: "未选择方案",
    readback: "Decaid 配方读回",
    held: "已保留",
    errorRetry: "重试读取",
    readyHint: "按冲煮头按键或点击开始",
    heated: "待机",
    ending: "正在停止",
    refreshContext: "重新读取配方",
    noteSaved: "已保存",
    inputUnit: "数值",
    saveCurrent: "更新方案",
  },
  en: {
    brand: "OneCup",
    history: "History",
    shotHistory: "Shot history",
    currentRecipe: "CURRENT RECIPE",
    chooseProfile: "Change profile ↗",
    dose: "Dose",
    yieldTarget: "Target yield",
    temperature: "Temperature",
    temperatureShort: "Temperature",
    applyDraft: "Apply to this cup",
    discard: "Reset",
    saveAs: "Save as new",
    profileDetails: "Profile details",
    lastShot: "LAST SHOT",
    noHistory: "No shots yet",
    liveWeight: "LIVE WEIGHT",
    pressure: "Pressure",
    machineFlow: "Machine flow",
    scaleFlow: "Scale flow",
    liveTemperature: "TEMPERATURE",
    profileOverview: "Profile preview",
    waitingData: "Waiting for device data",
    tare: "Tare",
    flush: "Flush",
    steam: "Steam",
    hotwater: "Hot water",
    addHotWater: "Add hot water",
    waterTemperature: "Water temperature",
    waterAmount: "Amount",
    moreSettings: "More settings",
    applyHotWater: "Apply settings",
    startHotWater: "Start hot water",
    hotWaterByWeight: "Stop by weight · scale tares at start",
    hotWaterByVolume: "Machine-measured volume",
    hotWaterPhysicalStart: "Apply, then press the hot-water button on the group head.",
    hotWaterApplied: "Hot-water settings applied and read back",
    hotWaterModeChanged: "The measuring mode changed. Review the amount before applying.",
    wake: "Wake",
    sleep: "Sleep",
    start: "Start espresso",
    stop: "Stop",
    chooseProfileTitle: "Choose a profile",
    previewHint: "Preview, then apply",
    back: "Back",
    applyProfile: "Use this profile",
    draftOnly: "Changes stay in your draft",
    clear: "Clear",
    cancel: "Cancel",
    done: "Done",
    refresh: "Refresh",
    save: "Save",
    profileName: "Profile name",
    settings: "Settings",
    settingOn: "Enabled",
    settingOff: "Disabled",
    currentSkinVersion: "Current version",
    updateTitle: "Automatic skin updates",
    updateHelp: "Off by default. Checks hourly and installs while idle with no unsaved edits. The paired helper only updates stable releases to stable releases. You can check manually at any time. Updates keep profiles, beans, shots and preferences.",
    usageTitle: "Share brewing data",
    usageHelp: "Off by default. Everything works without it. When on, each finished cup and each saved review is sent to the author of OneCup for usage statistics and curve research. The installation ID and version are also checked in weekly.",
    usageWhat: "What is sent: recipe and shot curves, dose and yield, bean details, taste scores and notes, machine model and software versions, time zone, a fixed machine ID derived from the serial number, and a random installation ID. Please keep personal information out of your notes.",
    usageWhere: "Where it goes: stats.zhouchenxing.com, a server run by the author. The server also records your IP address and the approximate location derived from it. Each record is kept for 12 months, then deleted automatically.",
    usageOff: "You can turn this off at any time. Sending stops and unsent data on this device is deleted. Data already sent stays on the server until its 12 months are up.",
    usageUnsaved: "This choice could not be saved. Open OneCup in Decaid on the tablet and try again.",
    chinaMirrorTitle: "China mirror server",
    chinaMirrorHelp: "On by default. Prefer the Gitee mirror; connection failures fall back to GitHub.",
    chinaMirrorUnsaved: "This server choice could not be saved. Check local storage.",
    updatePair: "Copy pairing key",
    updatePairHint: "Paste the public key in Decaid → Plugins → OneCup Update Helper settings and save.",
    updatePairCopyFailed: "Could not copy the public key. Try again in OneCup on the tablet.",
    updatePairRequired: "An update is available. Install OneCup Update Helper in Decaid, approve extension management, then copy the pairing public key into its settings.",
    updateCheck: "Check for updates",
    updateAvailable: "New version found; waiting for idle with no unsaved edits",
    updateAvailableOff: "New version found; turn on automatic updates to install",
    updateDisabled: "Automatic updates are off",
    updateWaiting: "Waiting for idle with no unsaved edits",
    updateScheduled: "Waiting for the next scheduled check. You can check manually now.",
    updateStableRequired: "The helper only updates stable releases to stable releases. Install a stable skin manually in Decaid.",
    updateMissing: "Installation unconfirmed. Check Decaid. If no installation is running, turn off automatic updates to clear the hold.",
    updateLegacyBusy: "The old helper was busy. This request was declined. Check Decaid for another installation. If none is active, turn off automatic updates to clear the hold.",
    updateLegacyVerify: "Check in Decaid that no installation is running. Automatic updates will stay off.",
    updateLegacyRelease: "I verified no install is running. Clear hold",
    updateLegacyFailed: "Could not verify the original device and update. Check Decaid and try again.",
    updateLegacyStatus: "Check the old helper's installation in automatic update settings",
    updateChecking: "Checking for updates…",
    updateInstalling: "Updating the skin. Please wait; machine Stop remains available",
    updateConfirming: "Verifying the installed version; do not repeat the installation",
    updateReload: "New version installed; waiting to reload while idle. Automatic reload stays off when updates are disabled",
    updateCurrent: "No applicable newer release",
    updateError: "Update did not complete. This page stays open; another check will run later",
    updateUnsupported: "This Decaid installation does not support or allow automatic installation. Install the skin manually in Decaid.",
    updateStorageError: "Storage is unavailable; no new automatic installation will start. Restore storage, reopen the page, then set it again.",
    updatePreferenceUnsaved: "This choice was not saved and applies only to this page. Restore storage, reopen the page, then set it again.",
    language: "Language",
    appearance: "Appearance",
    toggleTheme: "Light / Dark",
    serverAddress: "Decaid address",
    nativeSettings: "Decaid settings ↗",
    returnDashboard: "Back to Decaid dashboard",
    connect: "Connect",
    connecting: "Connecting",
    connected: "Connected",
    disconnected: "Disconnected",
    stale: "Readings are stale",
    ready: "Ready for this cup",
    running: "Extracting",
    finished: "This cup is ready",
    heating: "Preheating",
    machineSleeping: "Machine is asleep",
    unknownState: "Waiting for machine state",
    applied: "Applied · read back from Decaid",
    saved: "Profile saved",
    dirty: "Unapplied changes",
    unchanged: "Current settings",
    readOnly: "Extraction in progress · read only",
    connectionLost:
      "Connection lost. Last readings retained. Check the machine before continuing.",
    machineOffline:
      "The coffee machine is not connected. Controls are unavailable.",
    scaleOffline: "Scale disconnected",
    scale: "Scale",
    grinder: "CRYSTAL",
    target: "Target",
    ratio: "Ratio",
    stopReading: "At pump stop",
    settledNotConfirmed: "Dripping · final yield not confirmed",
    liveTrace: "This shot",
    lastTrace: "Previous shot",
    planned: "Setpoint preview · stages may end before their time limits",
    recordedTrace: "Live measurements received by this page",
    profileSearch: "Search profiles",
    current: "Current",
    noProfiles: "No matching profiles",
    choosePreview: "Select a profile to preview",
    profileNoLongerAvailable: "The selected profile was removed or hidden. Choose another profile.",
    steps: "stages",
    coffeeSensor: "Coffee sensor",
    waterSensor: "Water sensor",
    pressureMode: "Pressure control",
    flowMode: "Flow control",
    maxTime: "Up to",
    exitWeight: "Cumulative weight",
    limit: "limit",
    notes: "Profile notes",
    waitingConfirm: "Request sent · waiting for machine state",
    acceptedStop: "Stop requested · waiting for the machine",
    startFailed:
      "The machine did not start. Check its state or use the group-head button.",
    busy: "Working",
    notReady: "The machine is not ready",
    applyBeforeStart: "Apply or reset your changes first",
    error: "Action failed",
    loadError: "Could not load",
    retry: "Retry",
    nameRequired: "Enter a profile name",
    duplicateName: "That name is already in use",
    newProfile: "copy",
    historyLoad: "Loading shots",
    historySelect: "Select a shot to view its record",
    noMeasurements: "No measurements in this record",
    doseActual: "Dose",
    yieldActual: "Recorded yield",
    duration: "Recorded time",
    rating: "Enjoyment",
    ratingUnset: "Not rated",
    tastingNotes: "How did this cup taste?",
    saveRating: "Save notes",
    ratingSaved: "Notes saved",
    score: "/ 10",
    allProfiles: "All profiles",
    favorites: "Favorites",
    favorite: "Favorite",
    unfavorite: "Remove favorite",
    favoriteSaved: "Favorites updated",
    noFavorites: "Choose a profile and tap the star to add a favorite",
    requestFailed: "Request failed. Please try again.",
    scaleTared: "Tare requested",
    partialReadback: "Readback differs from your request. Your draft is retained. Reload before adjusting again.",
    integerOnly: "Enter a whole number",
    invalidValue: "Enter a number within the range",
    range: "Range",
    settingsSaved: "Settings read back",
    workflowChanged: "The machine recipe has changed. Review your draft.",
    noConnection: "Not connected to Decaid",
    version: "Decaid version",
    auxSettings: "Flush, steam and hot water",
    durationSetting: "Duration",
    flowSetting: "Flow",
    volumeSetting: "Volume",
    steamOff: "Steam heater off",
    steamTemperature: "Steam temperature",
    stopAtTemp: "Stop temperature",
    finishedDetails: "View this shot",
    compare: "Compare previous shot",
    clearCompare: "Clear comparison",
    compareCaption: "Solid: selected shot · dashed: preceding shot",
    noCompare: "No preceding shot to compare",
    review: "View",
    device: "Device",
    scan: "Scan",
    disconnect: "Disconnect",
    scaleDialog: "Connect a scale",
    scaleChoose: "Choose a discovered scale",
    scaleConnecting: "Connecting scale",
    scaleDisconnecting: "Disconnecting scale",
    scanDone: "Scan requested",
    noScale: "No Bluetooth scales found yet",
    scaleReady: "Scale connected",
    loading: "Loading",
    auxOnly: "Apply auxiliary settings",
    deviceControls: "Devices",
    scaleSleep: "Sleep scale",
    scaleWake: "Wake scale",
    unknown: "Unknown",
    noProfile: "No profile selected",
    readback: "Recipe read back from Decaid",
    held: "Retained",
    errorRetry: "Try loading again",
    readyHint: "Use the group-head button or Start espresso",
    heated: "Idle",
    ending: "Stopping",
    refreshContext: "Reload recipe",
    noteSaved: "Saved",
    inputUnit: "Value",
    saveCurrent: "Update profile",
  },
};
Object.assign(strings.zh, {
  displayTitle:"显示",activeBrightness:"使用亮度",sleepBrightness:"待机亮度",displayRotation:"图片轮播",displayTenMinutes:"10 分钟",displayTwentyMinutes:"20 分钟",displayPictures:"待机图片 ↗",displaySave:"保存显示设置",displaySystem:"跟随系统",displayActual:"当前屏幕：",displayRequested:"请求：",displayBatteryCap:"低电量亮度限制中",displayReading:"正在读取屏幕状态",displayDraft:"尚未保存；拖动不会改变屏幕亮度",displayShared:"保存到平板；自动切换由平板内嵌页面执行。100 为跟随系统。",displaySaved:"显示设置已保存并读回",displaySavedApplied:"显示设置已保存；当前亮度已读回",displaySavedPending:"显示设置已保存；当前机器状态待确认",displayUnsupported:"当前平台不支持屏幕亮度控制",displayReadFailed:"显示设置读取失败，请重新打开设置重试",displaySaveFailed:"显示设置保存未确认，请重新读取",displaySaveMismatch:"保存读回不一致，草稿已保留",displayBrightnessUnconfirmed:"屏幕亮度未确认，请重新读取",displaySavedUnconfirmed:"显示设置已保存；屏幕亮度尚未确认",
});
Object.assign(strings.en, {
  displayTitle:"Display",activeBrightness:"Active brightness",sleepBrightness:"Standby brightness",displayRotation:"Slideshow",displayTenMinutes:"10 minutes",displayTwentyMinutes:"20 minutes",displayPictures:"Standby pictures ↗",displaySave:"Save display settings",displaySystem:"System managed",displayActual:"Current screen: ",displayRequested:"Requested: ",displayBatteryCap:"Low-battery brightness limit",displayReading:"Reading display state",displayDraft:"Unsaved; moving a slider does not change screen brightness",displayShared:"Saved on the tablet. Its embedded skin manages automatic changes. 100 follows the system.",displaySaved:"Display settings saved and read back",displaySavedApplied:"Display settings saved; current brightness read back",displaySavedPending:"Display settings saved; machine state is unconfirmed",displayUnsupported:"Screen brightness control is unavailable on this platform",displayReadFailed:"Could not read display settings. Reopen Settings to retry",displaySaveFailed:"Display settings were not confirmed. Read them again",displaySaveMismatch:"Saved settings differ from the request. Your draft is retained",displayBrightnessUnconfirmed:"Couldn’t read screen brightness. Tap Retry.",displaySavedUnconfirmed:"Display settings saved; screen brightness is unconfirmed",
});
const t = (k) => strings[s.language]?.[k] ?? strings.zh[k] ?? k;
const paramSpec = {
  dose: { label: "dose", min: 1, max: 100, step: 0.1, unit: "g" },
  target: { label: "yieldTarget", min: 0, max: 2000, step: 1, unit: "g" },
  temperature: {
    label: "temperature",
    min: 20,
    max: 100,
    step: 0.5,
    unit: "°C",
  },
};
const auxiliarySpecs = {
  "rinseData.targetTemperature": {
    label: "temperature",
    min: 20,
    max: 100,
    step: 1,
    unit: "°C",
  },
  "rinseData.duration": {
    label: "durationSetting",
    min: 1,
    max: 300,
    step: 1,
    unit: "s",
  },
  "rinseData.flow": {
    label: "flowSetting",
    min: 0.1,
    max: 10,
    step: 0.1,
    unit: "mL/s",
  },
  "hotWaterData.targetTemperature": {
    label: "temperature",
    min: 20,
    max: 100,
    step: 1,
    unit: "°C",
  },
  "hotWaterData.duration": {
    label: "durationSetting",
    min: 1,
    max: 300,
    step: 1,
    unit: "s",
  },
  "hotWaterData.volume": {
    label: "volumeSetting",
    min: 0,
    max: 2000,
    step: 1,
    unit: "mL",
  },
  "hotWaterData.flow": {
    label: "flowSetting",
    min: 0.1,
    max: 10,
    step: 0.1,
    unit: "mL/s",
  },
  "steamSettings.targetTemperature": {
    label: "steamTemperature",
    min: 135,
    max: 160,
    step: 1,
    unit: "°C",
  },
  "steamSettings.duration": {
    label: "durationSetting",
    min: 1,
    max: 300,
    step: 1,
    unit: "s",
  },
  "steamSettings.flow": {
    label: "flowSetting",
    min: 0.1,
    max: 3,
    step: 0.1,
    unit: "mL/s",
  },
  "steamSettings.stopAtTemperature": {
    label: "stopAtTemp",
    min: 0,
    max: 100,
    step: 1,
    unit: "°C",
  },
};
const profileOf = (p) => p?.profile ?? p;
const viewOf = (w) => ({
  name: w?.profile?.title || t("noProfile"),
  dose: num(w?.context?.targetDoseWeight),
  target: num(w?.context?.targetYield),
  temperature: num(w?.profile?.steps?.[0]?.temperature),
});
const dirty = () =>
  !!s.workflow && JSON.stringify(s.workflow) !== JSON.stringify(s.draft);
const hotWaterDirty = () =>
  !!s.hotWaterDraft &&
  JSON.stringify(s.hotWaterDraft) !== JSON.stringify(s.workflow?.hotWaterData);
const hotWaterUsesWeight = (settings = s.settings) =>
  settings?.stopHotWaterAtWeight === true &&
  s.connection.scaleConnected === true &&
  settings?.gatewayMode !== "full";
const hotWaterUnit = () => (hotWaterUsesWeight() ? "g" : "mL");
const parameterSpec = (key) => {
  const spec = paramSpec[key] ?? auxiliarySpecs[key];
  return key === "hotWaterData.volume" && spec
    ? { ...spec, unit: hotWaterUnit() }
    : spec;
};
const machineState = () =>
  String(s.snapshot.machine?.state?.state ?? "").toLowerCase();
const activeStates = new Set([
  "espresso",
  "steam",
  "hotwater",
  "hotwater_rinse",
  "rinse",
  "flush",
  "cleaning",
  "descaling",
  "calibration",
  "fwupgrade",
  "airpurge",
  "busy",
  "selftest",
  "steamrinse",
]);
const running = () =>
  activeStates.has(machineState()) ||
  ["preheating", "pouring", "stopping"].includes(s.snapshot.shotState?.state);
const connected = () =>
  !!(
    s.connection.connected &&
    s.connection.machineConnected &&
    !s.connection.stale
  );
const editable = () =>
  connected() && !!s.info && !!s.workflow && !running() && !s.busy && !s.awaiting && !s.skinUpdating;
const canStartFromScreen = () => s.machineInfo?.GHC === false;
const ready = () =>
  connected() && !!s.info && !!s.workflow && !s.stopPending && !s.stopAwaiting &&
  machineState() === "idle" &&
  !running() &&
  !s.awaiting &&
  !s.busy &&
  !s.skinUpdating &&
  !(s.settings?.blockOnNoScale && !s.connection.scaleConnected);
const canStartEspresso = () =>
  ready() && s.mode !== "finished" && !s.workflowConflict && !dirty() && !s.modal;
const toast = (message, error = false) => {
  clearTimeout(toast.timer);
  $("toast").textContent = message;
  $("toast").classList.toggle("error", error);
  $("toast").hidden = false;
  toast.timer = setTimeout(
    () => ($("toast").hidden = true),
    error ? 6500 : 2800,
  );
};
function status(message, error = false) {
  s.error = error ? message : "";
  $("actionStatus").textContent = message;
  $("actionStatus").classList.toggle("error", error);
}
function explainError(error) {
  if (error?.code) {
    const message = t(error.code);
    if (message !== error.code)
      return error.code === "apiRequestFailed" ? `${message} (${error.status})` : message;
  }
  if (s.language === "en" && /[\u3400-\u9fff]/u.test(error?.message || "")) return t("requestFailed");
  if (error instanceof TypeError) return t("apiNetworkError");
  return error?.message || t("requestFailed");
}
function localize() {
  document.documentElement.lang = s.language === "zh" ? "zh-CN" : "en";
  $("connectionButton").setAttribute("aria-label",s.language === "zh" ? "连接状态" : "Connection status");
  $("powerButton").setAttribute("aria-label",s.language === "zh" ? "休眠或唤醒" : "Sleep or wake");
  $("chart").setAttribute("aria-label",s.language === "zh" ? "压力、机器流量、咖啡温度、杯流及杯重曲线" : "Pressure, machine flow, coffee temperature, cup flow and weight chart");
  for (const [id,zh,en] of [["pressureGauge","压力","Pressure"],["flowGauge","机器流量","Machine flow"],["temperatureGauge","咖啡温度","Coffee temperature"]]) $(id).setAttribute("aria-label",s.language==='zh'?zh:en);
  document.querySelectorAll('[data-step]').forEach(button=>{
    const [key,direction]=button.dataset.step.split(':');
    button.setAttribute('aria-label',(Number(direction)<0?(s.language==='zh'?'减少':'Decrease '):(s.language==='zh'?'增加':'Increase '))+t(paramSpec[key]?.label||key));
  });
  document.querySelector('[data-key="delete"]')?.setAttribute('aria-label',s.language==='zh'?'退格':'Backspace');
  document
    .querySelectorAll("[data-i18n]")
    .forEach((el) => (el.textContent = t(el.dataset.i18n)));
  $("languageButton").textContent = s.language === "zh" ? "EN" : "中";
  $("profileSearch").placeholder = t("profileSearch");
  $("profileSearch").setAttribute("aria-label", t("profileSearch"));
  $("themeButton").setAttribute("aria-label", t("toggleTheme"));
  $("settingsButton").setAttribute("aria-label", t("settings"));
  document.querySelectorAll("[data-close]").forEach((b) => {
    if (!b.dataset.i18n) b.setAttribute("aria-label", t("back"));
  });
  render();
  if (s.modal === "profileDialog") renderProfiles();
  if (s.modal === "settingsDialog") renderSettings();
  if(skinUpdater)renderUpdateNotice(skinUpdater.status);
}
function setTheme(theme) {
  s.theme = theme;
  store.set("theme", theme);
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content =
    theme === "dark" ? "#171c1b" : "#f4f3ef";
  renderChart();
}
function toggleLanguage() {
  s.language = s.language === "zh" ? "en" : "zh";
  store.set("language", s.language);
  localize();
}
function openDialog(id) {
  if (s.modal === "scaleDialog" && id !== s.modal) s.scalePanelSequence = (s.scalePanelSequence ?? 0) + 1;
  s.focusBefore = document.activeElement;
  document
    .querySelectorAll(".overlay")
    .forEach((el) => (el.hidden = el.id !== id));
  s.modal = id;
  render();
  $(id).querySelector("input,button:not(:disabled),textarea")?.focus();
}
function leaveHistory(next) {
  const shot = s.selectedShot, notes = $("tastingNotes"), rating = $("enjoyment");
  if (notes?.disabled) { toast(t("busy")); return; }
  const changed = shot && notes && rating && (
    notes.value !== (shot.annotations?.espressoNotes ?? "") ||
    (rating.dataset.touched === "true" && Number(rating.value) !== shot.annotations?.enjoyment)
  );
  if (!changed) return next();
  window.ceramicUI.confirmHistoryDiscard(() => {
    if (s.selectedShot === shot && s.modal === "historyDialog" && !running()) next();
  });
}
function requestDialogClose() {
  if (s.modal === "historyDialog") leaveHistory(closeDialog);
  else closeDialog();
}
function closeDialog() {
  globalThis.window?.profileLibrary?.close();
  const guard=document.createElement("div");guard.className="dismiss-guard";document.body.append(guard);setTimeout(()=>guard.remove(),350);
  s.customNumber=null;
  const returnTo = s.modal === "keypadDialog" ? s.keyReturn
    : s.modal === "saveDialog" && s.ceramicDraftActive ? "ceramicAdjustDialog" : null;
  window.ceramicUI?.beforeClose?.(s.modal);
  if (s.modal === "scaleDialog" && s.scaleBusy) toast(t("scaleConnectingBackground"));
  if (s.modal === "scaleDialog") s.scalePanelSequence = (s.scalePanelSequence ?? 0) + 1;
  if (s.modal === "historyDialog") s.historySequence++;
  if (s.modal === "hotWaterDialog") {
    s.hotWaterDraft = null;
    s.hotWaterSequence = (s.hotWaterSequence ?? 0) + 1;
  }
  if (s.modal) $(s.modal).hidden = true;
  s.modal = null;
  s.selectedKey = null;
  s.keyReturn = null;
  s.focusBefore?.focus?.();
  if (returnTo) {
    openDialog(returnTo);
    return;
  }
  render();
}
function markWorkflowConflict(workflow, reason = s.workflowConflictReason || "workflowConflictNotice") {
  s.externalWorkflow = clone(workflow);
  s.workflowConflict = true;
  s.workflowConflictReason = reason;
  status(t(reason), true);
  render();
}
function setWorkflow(workflow, { force = false, profileIdentity } = {}) {
  if (!workflow?.profile) return;
  if (!force && (s.ceramicDraftActive || dirty() || hotWaterDirty() || s.workflowConflict)) {
    if (
      s.workflowConflict ||
      JSON.stringify(workflow) !== JSON.stringify(s.workflow)
    ) {
      markWorkflowConflict(workflow);
    }
    return;
  }
  const unchangedProfile = JSON.stringify(workflow.profile) === JSON.stringify(s.workflow?.profile);
  // Distinguish a user-selected source from a catalog inference. Inferences must
  // be re-evaluated when a later library response introduces another match.
  const retainedExplicit = unchangedProfile && s.profileIdentity && s.profileIdentitySource === "explicit";
  s.profileIdentity = profileIdentity !== undefined ? profileIdentity
    : retainedExplicit ? s.profileIdentity : resolveProfileIdentity(workflow.profile, s.profiles);
  s.profileIdentitySource = profileIdentity !== undefined
    ? (profileIdentity ? "explicit" : null) : retainedExplicit ? "explicit" : "inferred";
  const binding=workflow.context?.extras?.thisCupProfileBinding;
  if(profileIdentity===undefined && binding && binding.execution===profileExecutionKey(workflow.profile) && s.profiles.some(e=>e.id===binding.id)){
    s.profileIdentity=binding.id;
    s.profileIdentitySource="binding";
  }
  s.workflowRevision = (s.workflowRevision ?? 0) + 1;
  s.workflow = clone(workflow);
  s.draft = clone(workflow);
  if (s.hotWaterDraft) s.hotWaterDraft = clone(workflow.hotWaterData);
  s.externalWorkflow = null;
  s.workflowConflict = false;
  s.workflowConflictReason = null;
  render();
}
let profileLibraryRequest = 0;
async function refreshProfileLibrary() {
  const sourceClient = client, request = ++profileLibraryRequest;
  const revision = s.workflowRevision ?? 0;
  const profiles = await sourceClient.get("/profiles?visibility=visible");
  if (sourceClient !== client || request !== profileLibraryRequest || revision !== (s.workflowRevision ?? 0)) return false;
  if (!Array.isArray(profiles)) throw new TypeError("Invalid profile library");
  s.profiles = profiles;
  if (s.modal === "profileDialog" && s.selectedProfile) {
    s.selectedProfile = profiles.find(e => e.id === s.selectedProfile.id && e.visibility !== "hidden") ?? null;
    s.selectedProfileUnavailable = !s.selectedProfile;
  }
  const binding=s.workflow?.context?.extras?.thisCupProfileBinding;
  if(s.profileIdentitySource==="explicit" && profiles.some(e=>e.id===s.profileIdentity)){
    // A confirmed selection wins over inherited context from the prior recipe.
  }else if(binding && binding.execution===profileExecutionKey(s.workflow?.profile) && profiles.some(e=>e.id===binding.id)){
    s.profileIdentity=binding.id;
    s.profileIdentitySource="binding";
  }else{
    s.profileIdentity=resolveProfileIdentity(s.workflow?.profile, profiles);
    s.profileIdentitySource="inferred";
  }
  render();
  return true;
}
let workflowPollTimer = null;
let workflowPollClosed = false;
async function pollWorkflow() {
  if (!workflowPollClosed) displayManager?.tick({settingsOpen:s.modal === "settingsDialog"});
  if (
    workflowPollClosed ||
    !client ||
    (!s.workflow && !s.retryContext) ||
    s.workflowPollInFlight ||
    s.busy ||
    s.awaiting
  )
    return;
  const sourceClient = client;
  const revision = s.workflowRevision ?? 0;
  s.workflowPollInFlight = true;
  try {
    if (s.retryContext) {
      await loadInitialContext(sourceClient, s.connectSequence, false);
      return;
    }
    const workflow = await sourceClient.get("/workflow");
    if (
      workflowPollClosed ||
      sourceClient !== client ||
      s.busy ||
      s.awaiting ||
      revision !== (s.workflowRevision ?? 0)
    )
      return;
    const needsLibrary = !s.profileIdentity || JSON.stringify(workflow.profile) !== JSON.stringify(s.workflow?.profile);
    if (s.workflowConflict || JSON.stringify(workflow) !== JSON.stringify(s.workflow)) {
      // Do not briefly bind an external profile using the previous catalog while
      // the fresh catalog is still loading. Publish its recipe immediately.
      setWorkflow(workflow, needsLibrary ? {profileIdentity:null} : {});
    }
    // Publish the verified workflow first; catalog latency must not delay it.
    if (needsLibrary) await refreshProfileLibrary().catch(() => {});
  } catch {
    // Keep the local draft. A failed read never implies that a remote recipe is unchanged.
  } finally {
    s.workflowPollInFlight = false;
  }
}
function startWorkflowPolling() {
  clearInterval(workflowPollTimer);
  workflowPollClosed = false;
  workflowPollTimer = setInterval(pollWorkflow, 2500);
}

function setParam(key, value) {
  if (!editable()) return;
  const spec = paramSpec[key] ?? auxiliarySpecs[key];
  if (!spec || !Number.isFinite(value) || value < spec.min || value > spec.max)
    throw new Error(t("invalidValue"));
  if (auxiliarySpecs[key]?.step === 1 && !Number.isInteger(value)) throw new Error(t("integerOnly"));
  const w = clone(s.draft);
  if (key === "dose") {
    w.context = { ...w.context, targetDoseWeight: value };
  } else if (key === "target") {
    w.context = { ...w.context, targetYield: value };
    w.profile.target_weight = value;
  } else if (key === "temperature") {
    const original = num(w.profile.steps?.[0]?.temperature);
    if (original === null) throw new Error(t("loadError"));
    const delta = value - original;
    w.profile.steps = w.profile.steps.map((step) =>
      num(step.temperature) === null
        ? step
        : {
            ...step,
            temperature:
              Math.round((Number(step.temperature) + delta) * 100) / 100,
          },
    );
    if (
      w.profile.steps.some(
        (step) =>
          num(step.temperature) !== null &&
          (step.temperature < 20 || step.temperature > 100),
      )
    )
      throw new Error(t("invalidValue"));
  } else {
    const [group, field] = key.split(".");
    if (!w[group] || !(field in w[group])) throw new Error(t("loadError"));
    w[group][field] = value;
  }
  s.draft = w;
  render();
}
function getParam(key) {
  if (paramSpec[key]) return viewOf(s.draft)[key];
  const [group, field] = key.split(".");
  return num(s.draft?.[group]?.[field]);
}
function openKeypad(key) {
  if (!editable()) return;
  const spec = parameterSpec(key);
  const fromHotWater = s.modal === "hotWaterDialog";
  const value = fromHotWater
    ? num(s.hotWaterDraft?.[key.split(".")[1]])
    : getParam(key);
  if (!spec || value === null) return;
  s.selectedKey = key;
  s.keyText = String(value);
  s.keyFresh = true;
  s.keyReturn = fromHotWater
    ? "hotWaterDialog"
    : ["settingsDialog","ceramicAdjustDialog","ceramicSteamDialog"].includes(s.modal) ? s.modal : null;
  openDialog("keypadDialog");
  $("keypadTitle").textContent = t(spec.label);
  $("keypadUnit").textContent = spec.unit;
  $("keypadRange").textContent =
    `${t("range")} ${spec.min}–${spec.max} ${spec.unit}`;
  $("keypadError").textContent = "";
  renderKeypad();
}
function renderKeypad() {
  $("keypadValue").textContent = s.keyText || "—";
  const spec = parameterSpec(s.selectedKey);
  if (spec) {
    $("keypadUnit").textContent = spec.unit;
    $("keypadRange").textContent =
      `${t("range")} ${spec.min}–${spec.max} ${spec.unit}`;
  }
  const integer = auxiliarySpecs[s.selectedKey]?.step === 1;
  document.querySelector('[data-key="."]').disabled = integer;
  if (integer) $("keypadRange").textContent += " · " + t("integerOnly");
  const value = num(s.keyText);
  $("keypadDone").disabled =
    (integer && !Number.isInteger(value)) ||
    !spec ||
    value === null ||
    value < spec.min ||
    value > spec.max ||
    !editable();
}
function keypadInput(key) {
  if (key === "delete") {
    s.keyText = s.keyFresh ? "" : s.keyText.slice(0, -1);
    s.keyFresh = false;
  } else if (key === ".") {
    if (auxiliarySpecs[s.selectedKey]?.step === 1) return;
    if (s.keyFresh) s.keyText = "0";
    if (!s.keyText.includes(".")) s.keyText = (s.keyText || "0") + ".";
    s.keyFresh = false;
  } else if (/^\d$/.test(key)) {
    if (s.keyFresh) {
      s.keyText = key;
      s.keyFresh = false;
    } else if (s.keyText.length < 7) {
      s.keyText = s.keyText === "0" ? key : s.keyText + key;
    }
  }
  renderKeypad();
}
async function withWrite(fn, success, onError) {
  if (!editable()) return false;
  s.busy = true;
  s.workflowRevision = (s.workflowRevision ?? 0) + 1;
  render();
  try {
    await fn();
    if (success) {
      status(success);
      toast(success);
    }
    return true;
  } catch (error) {
    if (["partialReadback", "apiWorkflowSuperseded", "apiWorkflowConflict"].includes(error?.code))
      markWorkflowConflict(error.details?.readback, error.code);
    status(explainError(error), true);
    if (onError) onError(error);
    else toast(explainError(error), true);
    return false;
  } finally {
    s.busy = false;
    render();
  }
}
async function applyDraft() {
  if (!dirty()) return;
  if (s.workflowConflict) {
    status(t(s.workflowConflictReason || "workflowConflictNotice"), true);
    return;
  }
  const requested = clone(s.draft);
  const expected = clone(s.workflow);
  const sourceProfileId = s.profileIdentity;
  requested.context={...requested.context,extras:{...requested.context?.extras,thisCupProfileBinding:sourceProfileId?{id:sourceProfileId,execution:profileExecutionKey(requested.profile)}:null}};
  const applied = await withWrite(async () => {
    const current = await client.get("/workflow");
    if (JSON.stringify(current) !== JSON.stringify(expected)) {
      markWorkflowConflict(current);
      throw new Error(t("workflowConflictNotice"));
    }
    let read;
    try {
      read = await client.saveWorkflow(requested, expected);
    } catch (error) {
      if (error?.code === "workflowConflictNotice") {
        s.workflowConflict = true;
        try {
          markWorkflowConflict(await client.get("/workflow"));
        } catch {
          render();
        }
        throw new Error(t("workflowConflictNotice"));
      }
      throw error;
    }
    setWorkflow(read, { force: true, profileIdentity: sourceProfileId });
  }, t("applied"));
  if(applied) window.ceramicUI?.draftApplied?.();
}
async function resetDraft() {
  if (!editable()) return;
  await withWrite(async () => {
    const current = await client.get("/workflow");
    if (!current?.profile) throw new Error(t("loadError"));
    setWorkflow(current, { force: true });
  }, t("workflowReloaded"));
}

async function sendCommand(action) {
  if (action === "stop") {
    // Firmware uploads have their own native cancellation lifecycle.
    if (machineState() === "fwupgrade") {
      toast(s.language === "zh" ? "请在 Decaid 固件页面管理更新" : "Manage the update in Decaid’s firmware screen.");
      return;
    }
    const sentAt = globalThis.performance?.now() ?? Date.now();
    if (s.stopPending && sentAt - s.stopSentAt < 1000) return;
    s.stopSentAt = sentAt;
    const stopClient = client;
    const stopSequence = s.connectSequence;
    const currentStop = () => s.stopSentAt === sentAt && client === stopClient && s.connectSequence === stopSequence;
    s.stopPending = true;
    s.awaiting = null;
    render();
    try {
      await stopClient.command("stop");
      if (!currentStop()) return;
      s.stopAwaiting = !(connected() && machineState() === "idle");
      status(
        t(
          s.stopAwaiting ? "acceptedStop" : "stopped",
        ),
      );
    } catch (error) {
      if (!currentStop()) return;
      s.stopAwaiting = false;
      status(explainError(error), true);
      toast(explainError(error), true);
    } finally {
      setTimeout(() => {
        if (!currentStop()) return;
        s.stopPending = false;
        render();
      }, 700);
    }
    return;
  }
  if (s.skinUpdating) { toast(t(skinUpdater?.status?.legacyConflict?'updateLegacyStatus':'updateInstalling')); return; }
  if (!connected()) {
    toast(t("noConnection"), true);
    return;
  }
  if (s.awaiting || s.busy || s.stopPending || s.stopAwaiting || running()) return;
  if (
    ["espresso", "flush", "steam", "hotwater"].includes(action) &&
    !canStartFromScreen()
  ) {
    toast(t("physicalStart"));
    return;
  }
  if (action === "espresso" && dirty()) {
    toast(t("applyBeforeStart"), true);
    return;
  }
  if (action === "espresso" && !canStartEspresso()) {
    toast(t("notReady"), true);
    return;
  }
  if (
    ["flush", "steam", "hotwater"].includes(action) &&
    machineState() !== "idle"
  ) {
    toast(t("notReady"), true);
    return;
  }
  if (action === "flush" && s.modal === "settingsDialog") closeDialog();
  const request = s.awaiting = { action, at: Date.now() };
  s.stopAwaiting = false;
  status(t("waitingConfirm"));
  render();
  try {
    await client.command(action);
    setTimeout(() => {
      if (s.awaiting === request) {
        s.awaiting = null;
        status(
          action === "espresso" ? t("startFailed") : t("waitingConfirm"),
          true,
        );
        render();
      }
    }, 9000);
  } catch (error) {
    if (s.awaiting !== request) return;
    s.awaiting = null;
    status(explainError(error), true);
    toast(explainError(error), true);
    render();
  }
}
function commandConfirmed() {
  if (s.stopAwaiting && connected() && machineState() === "idle") {
    s.stopAwaiting = false;
    status(t("stopped"));
  }
  if (!s.awaiting) return;
  const state = machineState();
  const action = s.awaiting.action;
  const matched =
    action === "wake"
      ? state === "idle"
      : action === "sleep"
        ? state === "sleeping"
        : action === "flush"
          ? ["hotwater_rinse", "rinse", "flush"].includes(state)
          : state === action;
  if (matched) {
    s.awaiting = null;
    status("");
  }
}
function sampleOf(snapshot, origin) {
  const m = snapshot?.machine;
  if (!m) return null;
  const timestamp = Date.parse(m.timestamp);
  if (!Number.isFinite(timestamp)) return null;
  return {
    time: (timestamp - origin) / 1000,
    pressure: num(m.pressure),
    flow: num(m.flow),
    temperature: num(m.groupTemperature),
    scaleFlow: num(snapshot.scale?.weightFlow),
    weight: num(snapshot.scale?.weight),
    targetPressure: num(m.targetPressure),
    targetFlow: num(m.targetFlow),
    targetTemperature: num(m.targetGroupTemperature),
    timestamp,
    preparation: isPreparation(m),
    frame: num(m.profileFrame),
  };
}
// Scale and machine snapshots arrive independently. Never stamp a newer
// scale reading onto an older machine point. Keep a small timestamped buffer.
function alignedScale(scale, machineTime) {
  // The connection callback follows this snapshot. Use the live owner here.
  const live = client?.connection ?? s.connection;
  const primary = client?.lastPrimaryScaleId ?? null;
  if (s.scaleSampleOwner !== primary) {
    s.scaleSamples = [];
    s.scaleSampleOwner = primary;
  }
  const timestamp = Date.parse(scale?.timestamp);
  if (!live.scaleConnected || live.scaleStale || live.scaleStreamConnected === false || !Number.isFinite(timestamp)) {
    s.scaleSamples = [];
    return null;
  }
  s.scaleSamples ??= [];
  const index = s.scaleSamples.findIndex(item => item.timestamp === timestamp);
  const item = { timestamp, scale: { ...scale } };
  if (index >= 0) s.scaleSamples[index] = item;
  else s.scaleSamples.push(item);
  s.scaleSamples.sort((a,b) => a.timestamp-b.timestamp);
  if (s.scaleSamples.length > 128) s.scaleSamples.splice(0, s.scaleSamples.length-128);
  const sample = s.scaleSamples.findLast(item => item.timestamp <= machineTime);
  return sample && machineTime-sample.timestamp <= 5000 ? sample.scale : null;
}
let lastRunDraftAt = 0;
function persistRunDraft(force = false) {
  if (!s.runId || (!force && Date.now()-lastRunDraftAt < 2000)) return;
  lastRunDraftAt = Date.now();
  try { sessionStorage.setItem('thiscup.run', JSON.stringify({base:s.baseUrl,id:s.runId,origin:s.runOrigin,originKnown:s.runOriginKnown,trace:s.trace})); } catch {}
}
function onSnapshot(snapshot) {
  if ("machineInfo" in snapshot) s.machineInfo = snapshot.machineInfo;
  const incomingTime = Date.parse(snapshot.machine?.timestamp);
  const acceptedTime = Date.parse(s.snapshot.machine?.timestamp);
  if (Number.isFinite(incomingTime) && Number.isFinite(acceptedTime) && incomingTime < acceptedTime && !(snapshot.clockEpoch > (s.snapshot.clockEpoch ?? 0))) return;
  const previousState = machineState();
  let justStopped = false;
  const scaleForPoint = alignedScale(snapshot.scale, incomingTime);
  s.snapshot = { ...s.snapshot, ...snapshot };
  displayManager?.machineChanged();
  if (Array.isArray(snapshot.devices)) {
    const grinders = snapshot.devices.filter((device) => device.type === "grinder");
    const signature = JSON.stringify(grinders
      .map(({id, state, available}) => [id, state, available]).sort());
    const changed = s.grinderDeviceSignature !== signature && (s.grinderDeviceSignature !== undefined || grinders.length > 0);
    s.grinderDeviceSignature = signature;
    if (changed) client?.grinder.refreshObservation?.().catch(() => {});
  }
  const m = s.snapshot.machine;
  if (m) {
    const state = machineState();
    const ts = Date.parse(m.timestamp);
    const espresso = state === "espresso";
    if (state !== previousState && activeStates.has(state)) {
      window.ceramicUI?.operationStarted(state);
      if (s.modal && !(state === "steam" && s.modal === "ceramicSteamDialog")) {
        // A physical start must reveal the live controls, not reopen the
        // editor underneath a numeric keypad.
        s.keyReturn = null;
        closeDialog();
      }
    }
    const observedShotId=s.snapshot.shotState?.state!=='finished'?s.snapshot.shotState?.shotId:null;
    if(espresso&&usageReporter.enabled&&(previousState!=='espresso'||observedShotId&&observedShotId!==runTelemetryShotId)){
      runTelemetryShotId=observedShotId??null;
      runTelemetryMetadata=clone(cupEnvironmentMetadata());
      const frozenMetadata=runTelemetryMetadata,sourceClient=client;
      frozenMetadata.machineInfo=null;frozenMetadata.machine={machine_id:null,identity_status:'unknown'};
      runTelemetryIdentity=sourceClient.get('/machine/info').then(info=>{
        frozenMetadata.machineInfo=clone(info);return machineIdentity(info);
      }).catch(()=>{frozenMetadata.machineInfo=null;return {machine_id:null,identity_status:'unknown'}}).then(value=>{frozenMetadata.machine=value;return value;});
      runTelemetryBean=s.ceramicBean?.id===s.workflow?.context?.extras?.thisCupBeanId?beanSnapshot(s.ceramicBean):null;
    }
    const changedShot = observedShotId != null && s.runId != null && observedShotId !== s.runId;
    if (espresso && (previousState !== "espresso" || changedShot)) {
      s.restoredRunId = null;
      s.completedRunId = null;
      s.runGeneration = (s.runGeneration ?? 0) + 1;
      s.loadingFinishedId = null;
      s.loadedFinishedId = null;
      s.finishedReadFailure = null;
      s.mode = "running";
      s.trace = [];
      s.preheatTrace = []; s.preparing = isPreparation(m); s.collapseStarted = null; s.chartCursorTime = null;
      s.runOrigin = Number.isFinite(ts) ? ts : null;
      s.runOriginKnown = previousState !== "espresso" && !!previousState && !s.connection.stale;
      s.runWorkflow = clone(s.workflow);
      s.stopWeight = null;
      s.lastMachineTime = null;
      s.runId = s.snapshot.shotState?.state !== "finished" ? s.snapshot.shotState?.shotId ?? null : null;
      try {
        const saved = JSON.parse(sessionStorage.getItem('thiscup.run') || 'null');
        if (saved?.base === s.baseUrl && saved.id && saved.id === s.runId && saved.origin <= ts) {
          s.runOrigin = saved.origin;
          s.runOriginKnown = saved.originKnown === true;
          s.trace = saved.trace || [];
        }
      } catch {}
    }
    if (espresso && s.snapshot.shotState?.shotId && s.snapshot.shotState.state !== 'finished') {
      const id = s.snapshot.shotState.shotId;
      if(s.runId !== id || !s.restoredRunId) {
        try {
          const saved=JSON.parse(sessionStorage.getItem('thiscup.run')||'null');
          if(saved?.base===s.baseUrl&&saved.id===id&&saved.origin<=ts&&saved.trace?.at(-1)?.timestamp<=ts){
            s.runOrigin=saved.origin;s.runOriginKnown=saved.originKnown===true;s.trace=saved.trace;
          }
        } catch {}
        s.restoredRunId=id;s.runId=id;
      }
    }
    if (espresso && s.runOrigin !== null) {
      if (isProfileSample(m) && s.trace.some(p=>p.preparation)) {
        s.preheatTrace = s.trace.filter(p=>p.preparation);
        s.preheatChartBox = s.chartBox;
        s.trace = []; s.runOrigin = ts; s.runOriginKnown = true;
        s.collapseStarted = performance.now();
        persistRunDraft(true);
      }
      s.preparing = isPreparation(m);
      const point = sampleOf(
        {
          ...s.snapshot,
          scale: scaleForPoint,
        },
        s.runOrigin,
      );
      if (point && point.time >= 0) {
        if (s.trace.at(-1)?.timestamp === ts) s.trace[s.trace.length - 1] = point;
        else s.trace.push(point);
        if (s.trace.length > 10000) s.trace.splice(0, 100);
        s.lastMachineTime = ts;
        persistRunDraft();
      }
    }
    if (!espresso && (previousState === "espresso" || s.mode === "running") && ["idle", "sleeping", "needswater"].includes(state)) {
      s.mode = "finished";
      s.stopWeight = s.connection.scaleStale ? null : num(s.snapshot.scale?.weight);
      persistRunDraft(true);
      // A stale finished event may still describe the preceding cup.
      s.runId = s.runId ?? (s.snapshot.shotState?.state !== "finished" ? s.snapshot.shotState?.shotId ?? null : null);
      justStopped = true;
      if (!s.runId) refreshHistory(false);
    }
    if (espresso) { s.mode = "running"; if (s.snapshot.shotState?.shotId && s.snapshot.shotState.state !== "finished") s.runId = s.snapshot.shotState.shotId; }
    commandConfirmed();
  }
  // Machine idle and shot completion can arrive in either order. The shot
  // stream can also reset while an earlier history read is still pending.
  const finished = s.runId && s.snapshot.shotState?.state === "finished" && s.snapshot.shotState.shotId === s.runId;
  if (finished) s.completedRunId = s.runId;
  if ((justStopped || finished) && s.mode === "finished" && s.runId && s.loadedFinishedId !== s.runId)
    loadFinishedShot(s.runId);
  if(finished&&runTelemetryMetadata&&
      (telemetryFinishedMarker?.id!==s.runId||telemetryFinishedMarker?.client!==client)){
    const marker={id:s.runId,client},metadata=runTelemetryMetadata,bean=runTelemetryBean;
    telemetryFinishedMarker=marker;
    try{
      if(cupReporter?.remember(marker.id,{metadata,bean,identityPromise:runTelemetryIdentity}))void cupReporter.flush();
    }catch{
      if(telemetryFinishedMarker===marker)telemetryFinishedMarker=null;
      toast(s.language==='zh'?'本杯待上报标记未保存，请保留此页':'Pending cup marker could not be saved. Keep this page open.',true);
    }
  }
  scheduleRender();
}
async function loadFinishedShot(id, { retry = false } = {}) {
  const phase = s.completedRunId === id ? "finished" : "stopping";
  const failure = s.finishedReadFailure;
  if (!id || s.runId !== id) return;
  // The finished notification can arrive while an earlier stopping read is
  // still in flight. Persist its ID before the in-flight/history guards.
  if (phase === "finished" && s.runWorkflow?.context?.extras?.thisCupBeanId) {
    const prior=s.finishedInventoryQueue;
    const same=prior?.id===id && prior.client===client && prior.generation===s.runGeneration;
    if (!same || prior.status!=='done') {
      try {
        rememberInventoryShot(client,id);
        s.finishedInventoryQueue={id,client,generation:s.runGeneration,status:'done'};
      } catch {
        if (!same || prior.status!=='error') toast(s.language === 'zh' ? '本杯待补记信息未保存，请保留此页并重试' : 'Could not save the pending cup. Keep this page open and retry.', true);
        s.finishedInventoryQueue={id,client,generation:s.runGeneration,status:'error'};
      }
    }
  }
  if (s.loadingFinishedId === id || s.loadedFinishedId === id ||
      (!retry && failure?.id === id && failure.generation === s.runGeneration && failure.client === client && failure.phase === phase)) return;
  s.loadingFinishedId = id;
  const generation = s.runGeneration, sourceClient = client;
  const current = () => generation === s.runGeneration && sourceClient === client && s.runId === id;
  // Stopping precedes persistence. A later finished event gets its own bounded
  // window, including time for the history writer to commit after that event.
  const waits = phase === "finished" ? [500, 1000, 2000, 3000, 5000] : [500, 1000, 1500];
  try {
    let shot;
    for (let attempt = 0; attempt <= waits.length; attempt++) {
      if (!current()) return;
      try {
        shot = await sourceClient.shot(id);
        if (shot?.id === id) break;
        throw new Error("History returned a different shot");
      } catch (error) {
        if (attempt === waits.length) throw error;
      }
      await new Promise(resolve => setTimeout(resolve, waits[attempt]));
    }
    if (shot?.id === id && current() && s.mode !== "running") {
      s.loadedFinishedId = id;
      s.finishedReadFailure = null;
      s.lastShot = shot;
      if (shot.measurements?.length) s.trace = pointsOf(shot);
      if (shot.workflow) s.runWorkflow = clone(shot.workflow);
      status("");
      render();
      void syncFinishedInventory(shot, sourceClient);

      await refreshHistory(false);
    }
  } catch (error) {
    if (current()) {
      s.finishedReadFailure = {id, generation, client:sourceClient, phase};
      status(error.status === 404 ? (s.language === 'zh' ? '本次尚无历史记录，实时曲线已保留' : 'No saved shot is available. The live trace is retained.') : `${t("history")}: ${explainError(error)}`, true);
    }
  } finally {
    if (current() && s.loadingFinishedId === id) {
      s.loadingFinishedId = null;
      // A finished event can arrive while the stopping read is still pending.
      if (phase === "stopping" && s.loadedFinishedId !== id && s.completedRunId === id)
        loadFinishedShot(id);
    }
    render();
  }
}

async function syncFinishedInventory(shot, sourceClient=client) {
  if (!shot?.workflow?.context?.extras?.thisCupBeanId) return;
  const prior=s.inventorySync;
  if (prior?.id===shot.id && prior.client===sourceClient && ['pending','done'].includes(prior.status)) return;
  const sync={id:shot.id,client:sourceClient,status:'pending'};
  s.inventorySync=sync;
  const visible=()=>s.inventorySync===sync&&sourceClient===client&&s.runId===shot.id;
  try {
    rememberInventoryShot(sourceClient,shot.id);
    const result=await consumeSavedShot(sourceClient,shot);
    forgetInventoryShot(sourceClient,shot.id);
    sync.status='done';
    if(visible()&&result?.needsCalibration) toast(s.language==='zh'?'豆子消耗已记录，剩余库存需要称重校准':'Coffee use recorded. Weigh the remaining beans to check inventory.',true);
  } catch(error) {
    sync.status='error';
    if(visible()) toast(s.language==='zh'?'豆仓扣重未确认，可在品鉴页重试':'Inventory update not confirmed. Retry from the tasting page.',true);
  } finally {if(visible()) render();}
}

function onConnection(connection) {
  const wasHealthy=connected();
  s.connection = { ...s.connection, ...connection };
  displayManager?.machineChanged();
  document.body.classList.toggle("is-stale", !connected());
  if(!wasHealthy&&connected()) void recoverPendingInventory(client);
  scheduleRender();
}
const inventoryRecoveries=new WeakSet();
async function recoverPendingInventory(sourceClient) {
  if(!sourceClient||inventoryRecoveries.has(sourceClient))return;
  inventoryRecoveries.add(sourceClient);
  let failures=0;
  try {
    const ids=pendingInventoryIds(sourceClient);
    // Only explicitly observed completed cups enter this queue. Never scan or
    // deduct arbitrary historical shots. A reconnect performs one bounded pass.
    const previous=ids.indexOf(pendingInventoryCursor(sourceClient));
    const ordered=previous<0?ids:[...ids.slice(previous+1),...ids.slice(0,previous+1)];
    for(const id of ordered.slice(0,50)) {
      if(sourceClient!==client)break;
      // Advance after failures too, so an unavailable prefix cannot starve
      // later completed cups on subsequent reconnects.
      rememberInventoryAttempt(sourceClient,id);
      try {
        const shot=await sourceClient.shot(id);
        if(shot?.id!==id||!shot.workflow?.context?.extras?.thisCupBeanId)throw Error('Invalid queued shot');
        await consumeSavedShot(sourceClient,shot);
        forgetInventoryShot(sourceClient,id);
        if(s.inventorySync?.client===sourceClient&&s.inventorySync.id===id)s.inventorySync.status='done';
      } catch {failures++;}
    }
    if(ids.length>50)failures+=ids.length-50;
  } catch {failures++;}
  finally {
    inventoryRecoveries.delete(sourceClient);
    if(sourceClient===client){
      if(failures)toast(s.language==='zh'?'还有豆子消耗待补记，连接恢复后会重试':'Some coffee use is still pending and will retry after reconnection.',true);
      render();
    }
  }
}

async function connect(base) {
  let origin;
  try {
    const url = new URL(base);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password)
      throw new Error(t("invalidAddress"));
    origin = url.origin;
  } catch {
    $("settingsError").textContent = t("invalidAddress");
    return;
  }
  const sameAddress = origin === s.baseUrl;
  if (!sameAddress && (dirty() || hotWaterDirty() || s.workflowConflict)) {
    $("settingsError").textContent = t("draftBeforeAddressChange");
    return;
  }
  if (s.busy || s.awaiting) return;
  $("settingsError").textContent = "";
  const sequence = ++s.connectSequence;
  s.retryContext = false;
  s.stopPending = false;
  s.stopAwaiting = false;
  displayManager?.stop();
  s.grinderSubscription?.();
  window.thisCupGrinderPanel?.detachClient?.(sameAddress);
  s.grinderObserverStop?.();
  client?.close();
  s.scaleBusy = false;
  s.scaleTimerBusy = false;
  s.scaleTareBusy = false;
  if ($("scalePanelMessage")) setScalePanelMessage("");
  s.loadingFinishedId = null;
  s.favoriteBusy = false;
  s.favoritesReadSequence=(s.favoritesReadSequence??0)+1;
  runTelemetryMetadata=null;runTelemetryBean=null;runTelemetryIdentity=null;runTelemetryShotId=null;telemetryFinishedMarker=null;
  s.historySequence++;
  s.completedRunId = null;
  s.runGeneration = (s.runGeneration ?? 0) + 1;
  s.snapshot = {};
  if (!sameAddress) {
    Object.assign(s, {workflow:null,draft:null,machineInfo:null,info:null,settings:{},
      profiles:[],devices:[],favorites:[],profileIdentity:null,selectedProfile:null,hotWaterDraft:null,
      ceramicBean:null,preheatTrace:[],restoredRunId:null,stopWeight:null});
    s.trace=[];s.runId=null;s.runWorkflow=null;s.lastShot=null;s.selectedShot=null;
    s.history=[];s.comparison=null;s.mode='prepare';s.lastMachineTime=null;
    s.loadedFinishedId=null;s.loadingFinishedId=null;s.finishedReadFailure=null;
  }
  s.scaleSamples = [];
  s.connection = {
    connected: false,
    machineConnected: false,
    scaleConnected: false,
    stale: true,
  };
  render();
  try {
    s.baseUrl = origin;
    client = new DecaidClient(s.baseUrl);
    const displayClient = client;
    if (!sameAddress) { s.displayDraft = null; s.displayDirty = false; }
    displayManager = createDisplayManager({
      client:displayClient,
      isController:()=>canReturnToDashboard() && window.__DECENT_HOST__?.platform === "android" && document.visibilityState !== "hidden",
      getMachineState:()=>s.connection.machineConnected && !s.connection.stale ? machineState() : null,
      onChange:state=>{
        if (client !== displayClient) return;
        const previous = s.displaySettings?.preferences?.rotationMinutes ?? 20;
        s.displaySettings = state;
        if (!s.displayDirty) s.displayDraft = clone(state.preferences);
        if (previous !== state.preferences.rotationMinutes && machineState() === "sleeping" && !$("ambientScreen")?.hidden) scheduleAmbientRotation();
        if (s.modal === "settingsDialog") renderDisplaySettings();
      },
    });
    s.displaySettings = displayManager.state;
    if (s.modal === "settingsDialog") renderDisplaySettings();
    displayManager.refresh();
    s.grinderDeviceSignature = undefined;
    if (!sameAddress) {
      s.grinderOperationPending = false;
      s.grinderIdleDeviceId = null;
      s.grinderProtectionShown = false;
    }
    s.grinderSubscription = client.grinder.subscribe(() => renderDevicesAndAmbient());
    s.grinderObserverStop = client.grinder.observe();
    s.machineInfo = null;
    const subscribedClient = client;
    client.subscribe(snapshot => { if (client === subscribedClient) onSnapshot(snapshot); },
      connection => { if (client === subscribedClient) onConnection(connection); });
    s.retryContext = true;
    s.workflowPollInFlight = true;
    try { return await loadInitialContext(client, sequence, !sameAddress); }
    finally { if (sequence === s.connectSequence) s.workflowPollInFlight = false; }
  } catch (error) {
    if (sequence !== s.connectSequence) return;
    status(explainError(error), true);
    $("settingsError").textContent = explainError(error);
    render();
  }
}
async function loadInitialContext(sourceClient, sequence, force) {
  const context = await sourceClient.loadContext();
  if (sequence !== s.connectSequence || sourceClient !== client || workflowPollClosed) return;
  s.retryContext = false;
  $("settingsError").textContent = "";
  s.info = context.info;
  s.settings = context.settings ?? {};
  usageReporter?.refresh();
  skinUpdater?.refresh();
  s.devices = Array.isArray(context.devices) ? context.devices : [];
  s.profiles = Array.isArray(context.profiles) ? context.profiles : [];
  if (force) s.profileIdentity = null;
  setWorkflow(context.workflow, { force });
  store.set("baseUrl", s.baseUrl);
  window.thisCupGrinderPanel?.restoreClient?.();
  if (!s.workflowConflict) status("");
  await Promise.allSettled([loadFavorites(), refreshHistory(false)]);
  render();
  return true;
}
let renderPending = false;
function scheduleRender() {
  if (renderPending) return;
  renderPending = true;
  requestAnimationFrame(() => { renderPending = false; render(); });
}
function render() {
  updateWaterStatus(s.snapshot, s.connection, s.language);
  const current = viewOf(s.draft),
    base = viewOf(s.workflow),
    m = s.snapshot.machine ?? {},
    scale = s.snapshot.scale ?? {},
    state = machineState(),
    isRunning = running(),
    canEdit = editable();
  $("recipeName").textContent = current.name;
  $("recipeName").title = current.name;
  const coffee = s.draft?.context?.coffeeName;
  $("beanInfo").hidden = !coffee;
  $("beanInfo").textContent = [
    coffee,
    s.draft?.context?.coffeeRoaster,
    s.draft?.context?.grinderModel,
  ]
    .filter(Boolean)
    .join(" · ");
  for (const key of ["dose", "target", "temperature"]) {
    $(`${key}Value`).textContent = Number.isFinite(current[key]) ? current[key].toFixed(1) : "—";
    const element = document
      .querySelector(`[data-edit="${key}"]`)
      .closest(".parameter");
    element.classList.toggle("dirty", current[key] !== base[key]);
  }
  document
    .querySelectorAll("[data-edit],[data-step]")
    .forEach(
      (b) =>
        (b.disabled =
          !canEdit ||
          getParam(b.dataset.edit ?? b.dataset.step.split(":")[0]) === null),
    );
  $("applyDraft").disabled = !canEdit || !dirty() || !!s.workflowConflict;
  $("resetDraft").disabled = !canEdit || (!dirty() && !s.workflowConflict);
  $("resetDraft").textContent = t(
    s.workflowConflict ? "reloadRecipe" : "discard",
  );
  if ($("applyAux"))
    $("applyAux").disabled = !canEdit || !dirty() || !!s.workflowConflict;
  $("saveProfile").disabled = !canEdit;
  $("draftStatus").textContent = isRunning
    ? t("readOnly")
    : s.busy
      ? t("busy")
      : s.workflowConflict
        ? t(s.workflowConflictReason && s.workflowConflictReason !== "workflowConflictNotice" ? "readbackUnconfirmed" : "workflowConflict")
        : dirty()
          ? t("dirty")
          : s.workflow
            ? t("unchanged")
            : t("waitingData");
  $("draftStatus").classList.toggle("dirty", dirty());
  $("chooseProfile").disabled = isRunning || !!s.awaiting || s.busy || !s.connection.connected;
  $("profileDetails").disabled = !s.draft?.profile;
  $("connectionDot").className = connected()
    ? "online"
    : s.connection.connected
      ? "stale"
      : "";
  $("connectionText").textContent = s.connection.stale
    ? t("stale")
    : s.connection.connected
      ? t("connected")
      : t("connecting");
  $("deviceName").textContent =
    s.devices.find((d) => d.type === "machine" && d.state === "connected")
      ?.name ?? "";
  const alert =
    !s.connection.connected
      ? t("connectionLost")
      : s.connection.stale ? t("stale")
      : !s.connection.machineConnected
        ? t("machineOffline")
        : "";
  $("connectionAlert").textContent = alert;
  $("connectionAlert").hidden = !alert;
  let heading = t("ready");
  if (!m.state) heading = t("unknownState");
  else if (state === "sleeping") heading = t("machineSleeping");
  else if (["heating", "preheating"].includes(state)) heading = t("heating");
  else if (state === "needswater") heading = t("needsWater");
  else if (
    [
      "cleaning",
      "descaling",
      "fwupgrade",
      "busy",
      "error",
      "booting",
      "calibration",
      "selftest",
      "airpurge",
    ].includes(state)
  )
    heading = t("state_" + state);
  else if (s.mode === "finished" && !isRunning) heading = t("finished");
  else if (state === "espresso") heading = t("running");
  else if (["steam", "hotwater"].includes(state)) heading = t(state);
  else if (["hotwater_rinse", "rinse", "flush"].includes(state))
    heading = t("flush");
  else if (s.snapshot.shotState?.state === "preheating") heading = t("heating");
  $("stageTitle").textContent = heading;
  const step = s.workflow?.profile?.steps?.[Number(m.profileFrame)];
  $("phaseName").textContent = state === "espresso" ? stageLabel(step?.name,s.language) : "";
  const startHint = s.awaiting
    ? t("waitingConfirm")
    : !s.connection.scaleConnected
      ? t("scaleOffline")
      : state === "idle" && s.mode !== "finished"
        ? t(canStartFromScreen() ? "readyHint" : "physicalStart")
        : "";
  setGroupHeadHint($("stateDetail"), startHint,
    !s.awaiting && s.connection.scaleConnected && state === "idle" && s.mode !== "finished" ? "brew" : null);
  $("liveWeight").textContent = s.connection.scaleStale || num(scale.weight)===null?"—":Number(scale.weight).toFixed(1);
  $("tareWeight").textContent = `${fmt(scale.weight)} g`;
  $("weightNote").textContent =
    s.mode === "finished"
      ? t("settledNotConfirmed")
      : current.target !== null
        ? `${t("target")} ${fmt(current.target)} g`
        : "—";
  const duration = s.preparing && s.mode === "running" ? 0 : s.trace.length ? s.trace.at(-1).time : null;
  $("liveTime").innerHTML = `${num(duration)===null?"—":Number(duration).toFixed(1)}<small>s</small>`;
  const weight = s.connection.scaleStale ? null : num(scale.weight);
  $("weightProgress").style.width =
    weight !== null && current.target > 0
      ? `${Math.max(0, Math.min(100, (weight / current.target) * 100))}%`
      : "0%";
  drawGauge(
    "pressureGauge",
    num(m.pressure),
    12,
    num(m.targetPressure),
    "var(--green)",
  );
  drawGauge("flowGauge", num(m.flow), Math.max(10,Math.ceil(Math.max(num(m.flow)||0,num(m.targetFlow)||0)/2)*2), num(m.targetFlow), "var(--blue)");
  $("liveTemperature").textContent = fmt(m.groupTemperature);
  $("temperatureNote").textContent =
    m.mixTemperature !== undefined
      ? `${s.language === "zh" ? "混水" : "Mix"} ${fmt(m.mixTemperature)}°`
      : "—";
  $("startButton").hidden = !canStartFromScreen() || s.mode === "finished" || isRunning;
  $("startButton").disabled = !canStartEspresso();
  // Navigation must not cover Stop during the start preflight or a live operation.
  for (const id of ["connectionButton", "settingsButton", "shotHistoryButton", "recipeName"])
    $(id).disabled = isRunning || !!s.awaiting;
  $("startButton").querySelector("span").textContent =
    s.awaiting?.action === "espresso" ? t("waitingConfirm") : t("start");
  $("stopButton").hidden = state === "fwupgrade";
  $("stopButton").disabled = state === "fwupgrade";
  $("stopButton").classList.toggle("active", isRunning);
  $("stopButton").setAttribute("aria-busy", String(s.stopPending));
  $("powerButton").disabled =
    !connected() || isRunning || s.busy || s.skinUpdating || !!s.awaiting || !!s.modal;
  $("powerButton").querySelector("span").textContent =
    state === "sleeping" ? t("wake") : t("sleep");
  document.querySelectorAll("[data-command]").forEach((b) => {
    b.disabled = canStartFromScreen()
      ? !ready() || (!!s.modal && s.modal !== "settingsDialog")
      : !s.workflow || running() || s.busy || s.skinUpdating || (!!s.modal && s.modal !== "settingsDialog");
    b.querySelector("span").textContent = t(
      b.dataset.command,
    );
  });
  renderHotWater();
  $("stopWeight").textContent =
    s.stopWeight !== null ? `${t("stopReading")} ${fmt(s.stopWeight)} g` : "";
  $("chartDetails").textContent = s.trace.length
    ? s.mode === "running"
      ? t("liveTrace")
      : t("lastTrace")
    : t("profileOverview");
  $("chartCaption").textContent = s.trace.length
    ? t("recordedTrace")
    : t("planned");
  const previous = s.lastShot ?? s.history[0];
  $("lastShotTitle").textContent = previous?.workflow?.profile?.title ?? "—";
  $("lastShotSummary").textContent = previous
    ? `${fmt(previous.workflow?.context?.targetDoseWeight)} → ${fmt(shotYield(previous))} g · ${shotDate(previous.timestamp, true)}`
    : t("noHistory");
  $("lastShotButton").disabled = !previous;
  $("applyProfile").disabled = !s.selectedProfile || !canEdit || dirty() || hotWaterDirty() || !!s.workflowConflict;
  window.ceramicUI?.render();
  if (s.modal === "profileDialog") window.profileLibrary?.refresh();
  window.profileIntro?.render();
  window.onlineProfiles?.update();
  renderChart();
  renderDevicesAndAmbient();
  if (typeof window.thisCupDevicesRender === "function")
    window.thisCupDevicesRender({
      connection: s.connection,
      snapshot: s.snapshot,
      devices: s.devices,
    });
}
function drawGauge(id,value,max,target,color){
 const step=s.workflow?.profile?.steps?.[Number(s.snapshot.machine?.profileFrame)]??{};
 const limits=gaugeSpec(step,id==='pressureGauge'?'pressure':'flow');
 paintGauge($(id),{value,max,target:limits.limit===null?target:null,limit:limits.limit,color,label:id==='pressureGauge'?t('pressure'):t('machineFlow'),format:fmt});
}
function plannedPoints(profile) {
  const points = [];
  let time = 0;
  (profile?.steps ?? []).forEach((step, index) => {
    const seconds = num(step.seconds);
    if (seconds === null || seconds < 0) return;
    const point = {
      time,
      pressure: step.pump === "pressure" ? num(step.pressure) : null,
      flow: step.pump === "flow" ? num(step.flow) : null,
      temperature: num(step.temperature),
      scaleFlow: null,
      step: index,
    };
    points.push({ ...point });
    time += seconds;
    points.push({ ...point, time });
  });
  return points;
}
function pointsOf(shot) {
  const measurements = shotMeasurements(Array.isArray(shot?.measurements) ? shot.measurements : []);
  const first = measurements.find((x) =>
    Number.isFinite(Date.parse(x.machine?.timestamp)),
  );
  if (!first) return [];
  const origin = Date.parse(first.machine.timestamp);
  return measurements.map((x) => sampleOf(x, origin)).filter(Boolean);
}
function pathFor(points, key, x, y, options = {}) {
  return telemetryPath(points, key, x, y, options);
}
function plot(svg, points, { preview = false, comparison = null, live = false, transition = null, stageLabels = true } = {}) {
  const mainChart = svg.id === "chart";
  const width = Math.max(220, svg.clientWidth || 700),
    height = Math.max(90, svg.clientHeight || 180),
    left = preview ? 34 : mainChart ? 42 : 78,
    right = preview ? 48 : mainChart ? 40 : live ? 35 : 78,
    top = 28,
    bottom = live ? 10 : 23;
  const lastTime = Math.max(
    1,
    ...points.map((p) => p.time),
    ...(comparison ?? []).map((p) => p.time),
  );
  const baseInterval = lastTime > 120 ? 30 : lastTime > 60 ? 20 : lastTime > 40 ? 10 : 5;
  const interval = Math.max(baseInterval, Math.ceil(lastTime / Math.max(2, Math.floor((width-left-right)/65)) / 5)*5);
  // Endpoint labels sit inside the plot; the final sample reaches the edge.
  const maxTime = preview || !live ? lastTime : Math.max(10, lastTime);
  // Show the measured range more clearly while retaining explicit axis values.
  let magnitude = 0;
  for (const series of [points, comparison || []]) {
    for (const p of series) {
      magnitude = Math.max(magnitude, num(p.pressure) ?? 0, num(p.flow) ?? 0,
        num(p.scaleFlow) ?? 0, num(p.targetPressure) ?? 0, num(p.targetFlow) ?? 0);
    }
  }
  if (live) {
    for (const step of (s.runWorkflow || s.workflow)?.profile?.steps || []) {
      magnitude = Math.max(magnitude, num(step.pressure) ?? 0, num(step.flow) ?? 0);
    }
  }
  const requiredMax = live ? Math.max(6, magnitude * 1.1) : Math.max(10, magnitude);
  const axisStep = mainChart && !preview ? 1 : Math.max(2, Math.ceil(requiredMax / 20) * 2);
  const ymax = mainChart && !preview ? Math.max(10,Math.ceil(magnitude/2)*2) : Math.ceil(requiredMax / axisStep) * axisStep;
  const seam = transition ? transition.startFraction * (1-transition.progress) : 0;
  const x = (time) => left + (width-left-right) * (seam + (1-seam)*time/maxTime),
    y = (value) => top + (height - top - bottom) * (1 - value / ymax);
  const maxWeight=Math.max(60,...points.map(p=>num(p.weight)??0),...(comparison??[]).map(p=>num(p.weight)??0));
  const weightMax=Math.ceil(maxWeight/20)*20;
  const tempMin=0,tempMax=100;
  const yt = value => top + (height - top - bottom) * (1 - value / 100);
  const yw=v=>top+(height-top-bottom)*(1-v/weightMax);
  let content = "";
  if(!mainChart||preview)for(let i=0;i<=4;i++){let yy=top+(height-top-bottom)*i/4;content+=`<text class="chart-temperature-tick" x="${width-right+8}" y="${yy+6}">${fmt(tempMax-(tempMax-tempMin)*i/4,0)}</text>`;}
  if(!preview){
    const weightStep=weightMax<=80?20:Math.ceil(weightMax/80)*20;
    for(let value=mainChart?weightStep:0;value<=weightMax;value+=weightStep)content+=`<text class="chart-weight-tick" x="${mainChart?width-right+8:23}" y="${yw(value)+6}" text-anchor="${mainChart?'start':'end'}" fill="var(--purple)">${fmt(value,0)}</text>`;
    if(!mainChart)content+=`<path d="M27 ${top}V${height-bottom}" stroke="var(--purple)" stroke-width="1"/>`;
  }
  for (let value = 0; value <= ymax; value += axisStep) {
    content += `<path d="M${left} ${y(value)}H${width - right}" stroke="var(--line)" stroke-width=".7" opacity=".7"/><text class="chart-main-tick" x="${left - 8}" y="${y(value) + 3}" text-anchor="end">${fmt(value, 0)}</text>`;
  }
  const timeLabelY = live ? top - 8 : height - 5;
  for (let time = mainChart && !preview ? interval : 0; time <= maxTime; time += interval) {
    content += `<path d="M${x(time)} ${top}V${height - bottom}" stroke="var(--line)" stroke-width=".7" opacity=".55"/><text class="chart-time-tick" x="${x(time)}" y="${timeLabelY}" text-anchor="middle">${fmt(time, 0)}${live&&time===0?' s':''}</text>`;
  }
  if(maxTime%interval>interval*.35)content+=`<text class="chart-time-tick" x="${x(maxTime)}" y="${timeLabelY}" text-anchor="middle">${fmt(maxTime)}</text>`;
  content += `${(!mainChart||preview)&&!live?`<text x="${width - 5}" y="${height - 5}" text-anchor="end">s</text>`:''}${!mainChart&&!preview?'<text x="23" y="14" text-anchor="end" fill="var(--purple)">g</text>':''}`;
  content += `<path d="M${left} ${top}V${height-bottom}H${width-right}" stroke="var(--muted)" stroke-width="1"/><path d="M${width-right} ${top}V${height-bottom}" stroke="${mainChart&&!preview?'var(--purple)':'var(--muted)'}" stroke-width="1"/>`;
  const lines = [
    ["pressure", "var(--green)"],
    ["flow", "var(--blue)"],
    ["scaleFlow", "var(--brown)"],
    ["temperature", "var(--red)"],
    ["weight", "var(--purple)"],
  ];
  for (const [key, color] of lines) {
    if (comparison?.length)
      content += `<path d="${pathFor(comparison, key, x, key==="temperature"?yt:key==="weight"?yw:y)}" stroke="${color}" stroke-width="1.4" stroke-dasharray="5 5" opacity=".5"/>`;
    content += `<path data-chart-series="${key}" d="${pathFor(points, key, x, key==="temperature"?yt:key==="weight"?yw:y, {smooth: !preview})}" stroke="${color}" stroke-width="${preview ? 1.8 : 2}" ${preview ? 'stroke-dasharray="5 4"' : ""}/>`;
  }
  if(!preview && !(live && s.preparing)){
   for(const [key,color,scale] of [['targetPressure','var(--target-pressure)',y],['targetFlow','var(--target-flow)',y],['targetTemperature','var(--target-temperature)',yt]])content+=`<path d="${pathFor(points,key,x,scale,{smooth:false})}" stroke="${color}" stroke-width="1.2" stroke-dasharray="5 5"/>`;
   for(let i=1;i<points.length;i++)if(points[i].frame!==null&&points[i-1].frame!==null&&points[i].frame!==points[i-1].frame){
    const px=x(points[i].time);
    content+=`<path d="M${px} ${top}V${height-bottom}" stroke="var(--blue)" stroke-dasharray="5 5"/>`;
    if(stageLabels)content+=`<text class="chart-phase-label" x="${px}" y="${timeLabelY}" text-anchor="middle" fill="var(--blue)">${fmt(points[i].time)} s</text>`;
   }
   const last=points.at(-1);
   if(last){
    const labels=lines.filter(([key])=>num(last[key])!==null).map(([key,color])=>({key,color,position:(key==='temperature'?yt:key==='weight'?yw:y)(last[key])}));
    for(const label of labels)content+=`<g class="chart-end-label" data-series="${label.key}" data-point-x="${x(last.time)}" data-point-y="${label.position}"><path stroke="${label.color}" stroke-width=".7" opacity=".6"/><circle cx="${x(last.time)}" cy="${label.position}" r="2.5" fill="${label.color}" stroke="none"/><text x="0" y="0" fill="${label.color}">${Number(last[label.key]).toFixed(1)}${label.key==='weight'?' g':mainChart&&label.key==='temperature'?' °C':''}</text></g>`;
   }
  }
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.innerHTML = `<g fill="none" stroke-linejoin="round" stroke-linecap="round">${content}</g><g class="chart-cursor"></g>`;
  svg.querySelectorAll("text").forEach((el) => {
    if(!el.hasAttribute("fill"))el.setAttribute("fill", "var(--muted)");
    el.setAttribute("stroke", "none");
    el.style.fontSize = preview ? "12px" : `${Math.max(12,Math.min(20,window.innerWidth*.0126))}px`;
    el.style.fontFamily = "inherit";
  });
  // Use the rendered font bounds: CJK/serif fallback fonts can be taller than
  // their CSS size. Move labels only; sample markers and curves stay exact.
  const endLabels=[...svg.querySelectorAll('.chart-end-label')].map(group=>{
    const text=group.querySelector('text'),box=text.getBBox();
    return {group,text,box,target:Number(group.dataset.pointY),pointX:Number(group.dataset.pointX)};
  }).sort((a,b)=>a.target-b.target);
  if(endLabels.length){
    const lower=top+3,upper=height-bottom-3,gap=3;
    let edge=lower;
    for(const label of endLabels){label.center=Math.max(label.target,edge+label.box.height/2);edge=label.center+label.box.height/2+gap;}
    edge=upper;
    for(let i=endLabels.length-1;i>=0;i--){const label=endLabels[i];label.center=Math.min(label.center,edge-label.box.height/2);edge=label.center-label.box.height/2-gap;}
    // Keep the complete label box clear of the endpoint/cursor markers.
    const pointX=endLabels[0].pointX;
    const labelOnLeft=(mainChart||live) && pointX-left>100;
    const labelX=labelOnLeft?pointX-12:pointX+14;
    const labelLayer=document.createElementNS('http://www.w3.org/2000/svg','g');
    labelLayer.setAttribute('class','chart-end-label-layer');
    labelLayer.style.pointerEvents='none';
    for(const label of endLabels){
      label.text.setAttribute('x',labelX);
      if(labelOnLeft)label.text.setAttribute('text-anchor','end');
      label.text.setAttribute('y',label.center-label.box.y-label.box.height/2);
      const lineEnd=labelOnLeft?labelX+3:labelX-3;
      label.group.querySelector('path').setAttribute('d',Math.abs(label.center-label.target)>2?`M${label.pointX} ${label.target}L${lineEnd} ${label.center}`:'');
      // A real opaque backing survives the shared SVG text stroke reset.
      // Paint both backing and text after the cursor layer, not just markers.
      const box=label.text.getBBox(),backing=document.createElementNS('http://www.w3.org/2000/svg','rect');
      backing.setAttribute('class','chart-end-label-backing');
      backing.setAttribute('x',box.x-3);backing.setAttribute('y',box.y-1);
      backing.setAttribute('width',box.width+6);backing.setAttribute('height',box.height+2);
      backing.setAttribute('rx','2');
      backing.style.fill='var(--paper, #faf9f5)';backing.style.stroke='none';
      label.text.style.stroke='none';
      labelLayer.append(backing,label.text);
    }
    svg.append(labelLayer);
    const labelBoxes = [...labelLayer.querySelectorAll('rect')].map(rect => rect.getBBox());
    for (const tick of svg.querySelectorAll('.chart-temperature-tick')) {
      const overlaps = box => labelBoxes.some(label => box.x < label.x + label.width && box.x + box.width > label.x && box.y < label.y + label.height && box.y + box.height > label.y);
      if (overlaps(tick.getBBox())) {
        tick.setAttribute('x', width - 4);
        tick.setAttribute('text-anchor', 'end');
        if (overlaps(tick.getBBox())) tick.setAttribute('x', width - right - 5);
      }
    }
  }
  // Work in SVG coordinates after the endpoint and temperature labels are final.
  // Give each phase its position on the time axis before placing ordinary ticks.
  const phases = [...svg.querySelectorAll('.chart-phase-label')];
  if (!preview) {
    const fixed = [...svg.querySelectorAll('text:not(.chart-phase-label):not(.chart-time-tick), .chart-end-label-backing')]
      .map(el => el.getBBox());
    for (const label of [...phases, ...svg.querySelectorAll('.chart-time-tick')]) {
      const box = label.getBBox(), gap = 2;
      let best = null;
      // Try successive rows inward. On each row free intervals start or end
      // at existing labels; a tiny sideways nudge can avoid a whole axis.
      for (let row = 0; row * (box.height + gap) < height; row++) {
        const dy = row * (box.height + gap) * (live ? 1 : -1);
        if (best && Math.abs(dy) >= best.cost) break;
        const y = box.y + dy;
        if (y < -1 || y + box.height > height + 1) continue;
        const occupied = fixed.filter(other => y < other.y + other.height + gap && y + box.height + gap > other.y);
        const candidates = [box.x];
        for (const other of occupied) candidates.push(other.x - gap - box.width, other.x + other.width + gap);
        for (const x of candidates) {
          if (x < 0 || x + box.width > width) continue;
          const dx = x - box.x, cost = Math.abs(dx) * 6 + Math.abs(dy);
          if (best && cost >= best.cost) continue;
          if (occupied.some(other => x < other.x + other.width + gap - .01 && x + box.width + gap > other.x + .01)) continue;
          best = {dx, dy, cost};
        }
      }
      if (best && (best.dx || best.dy)) label.setAttribute('transform', `translate(${best.dx} ${best.dy})`);
      fixed.push({x:box.x + (best?.dx || 0), y:box.y + (best?.dy || 0), width:box.width, height:box.height});
    }
  }
  return { x, y, yt, yw, top, bottom, left, right, width, height, maxTime };
}
let chartCache = null;
let collapseAnimationFrame = null;
let chartDeferred = null;
function renderChart() {
  if (!$("chart") || (!running() && s.mode !== 'finished')) return;
  const el = $("chart"), now = performance.now();
  const latest=s.trace.at(-1);
  const key = [s.trace.length,latest?.timestamp,latest?.time,latest?.weight,latest?.scaleFlow,latest?.pressure,latest?.flow,latest?.temperature,s.workflowRevision,s.mode,s.language,s.theme,el.clientWidth,el.clientHeight].join('|');
  const collapsing = s.mode === "running" && s.collapseStarted != null && now-s.collapseStarted<1500;
  if (!collapsing && chartCache?.trace === s.trace && chartCache.key === key) return;
  if (!collapsing && running() && chartCache && now-chartCache.at < 200) {
    if(chartDeferred===null)chartDeferred=setTimeout(()=>{chartDeferred=null;renderChart();},200-(now-chartCache.at));
    return;
  }
  chartCache = {trace:s.trace,key,at:now};
  const points = s.trace.length ? s.trace : plannedPoints(s.draft?.profile);
  s.chartPoints = points;
  $("chartEmpty").hidden = points.length > 0;
  const progress=collapsing?collapseProgress(now,s.collapseStarted):1;
  const oldBox=s.preheatChartBox;
  const lastPreheat=s.preheatTrace?.at(-1);
  // Keep the measured interval between the last preheat sample and the first
  // extraction sample. Collapsing that interval to zero made temperature drops
  // look like a vertical axis instead of a connected telemetry segment.
  const beforeTime=num(lastPreheat?.timestamp),afterTime=num(points[0]?.timestamp);
  const boundaryGap=beforeTime!==null&&afterTime!==null?Math.max(0,(afterTime-beforeTime)/1000):0;
  const boundaryTime=(lastPreheat?.time || 0)+boundaryGap;
  const oldMaxTime=Math.max(oldBox?.maxTime || 1,boundaryTime);
  const startFraction=Math.min(1,boundaryTime/oldMaxTime);
  s.chartBox = plot($("chart"), points, { preview: !s.trace.length, live:s.mode==='running', transition:collapsing?{progress,startFraction}:null });
  if(collapsing && s.preheatTrace?.length){
    const b=s.chartBox;
    const x=t=>b.left+(b.width-b.left-b.right)*(t/oldMaxTime)*(1-progress);
    for(const [key,color,scale] of [['pressure','var(--green)',b.y],['flow','var(--blue)',b.y],['scaleFlow','var(--brown)',b.y],['temperature','var(--red)',b.yt],['weight','var(--purple)',b.yw]]){
      const overlay=document.createElementNS('http://www.w3.org/2000/svg','path');
      overlay.setAttribute('d',pathFor(s.preheatTrace,key,x,scale,{smooth:true}));
      overlay.dataset.chartPhase='preheat';overlay.dataset.chartSeries=key;
      overlay.setAttribute('fill','none');overlay.setAttribute('stroke',color);overlay.setAttribute('stroke-width','2');
      const opacity=String(Math.min(1,(1-progress)*5));
      overlay.setAttribute('opacity',opacity);el.append(overlay);
      // The two boundary samples can have different measured values. Join
      // their exact projections instead of shifting either sample to match.
      const before=s.preheatTrace.at(-1),after=points[0];
      if(num(before?.[key])!==null&&num(after?.[key])!==null){
       const join=document.createElementNS('http://www.w3.org/2000/svg','path');
       join.dataset.chartPhase='preheat-boundary';join.dataset.chartSeries=key;
       join.setAttribute('d',`M${x(before.time)} ${scale(before[key])}L${b.x(after.time)} ${scale(after[key])}`);
       join.setAttribute('fill','none');join.setAttribute('stroke',color);join.setAttribute('stroke-width','2');
       join.setAttribute('opacity',opacity);el.append(join);
      }
    }
    if(collapseAnimationFrame===null) collapseAnimationFrame=requestAnimationFrame(()=>{collapseAnimationFrame=null;chartCache=null;renderChart();});
  }
  if(s.trace.length) drawChartReading(s.mode==='finished'&&s.chartCursorTime!=null?points.reduce((best,p)=>Math.abs(p.time-s.chartCursorTime)<Math.abs(best.time-s.chartCursorTime)?p:best,points[0]):points.at(-1));
}
function showChartCursor(event) {
  if (!s.chartPoints.length || !s.chartBox) return;
  const rect = $("chart").getBoundingClientRect(),
    pos = event.clientX - rect.left,
    b = s.chartBox;
  const time = ((pos - b.left) / (b.width - b.left - b.right)) * b.maxTime;
  const p = s.chartPoints.reduce(
    (best, item) =>
      Math.abs(item.time - time) < Math.abs(best.time - time) ? item : best,
    s.chartPoints[0],
  );
  s.chartCursorTime=p.time;drawChartReading(p);
}
function drawChartReading(p){
 if(!p||!s.chartBox)return;
 let readout=$('ceramicChartReadout');
 if(!readout){readout=document.createElement('div');readout.id='ceramicChartReadout';$('chartWrap').parentElement.append(readout);}
 const series=[['pressure',t('pressure'),'bar','var(--green)'],['flow',s.language==='zh'?'流速':'Flow','mL/s','var(--blue)'],['temperature',s.language==='zh'?'咖啡温度':'Coffee temp','°C','var(--red)'],['scaleFlow',s.language==='zh'?'杯流':'Cup flow','g/s','var(--brown)'],['weight',s.language==='zh'?'杯重':'Cup weight','g','var(--purple)']];
 const reading=v=>num(v)===null?'—':Number(v).toFixed(1);
 readout.innerHTML=`<strong>${reading(p.time)} s</strong>`+series.map(([key,label,unit,color])=>`<span><i style="background:${color}"></i>${label} ${reading(p[key])} ${unit}</span>`).join('');
 const b=s.chartBox;
 $('chart').querySelector('.chart-cursor').innerHTML=(Math.abs(b.x(p.time)-(b.width-b.right))>1?`<path d="M${b.x(p.time)} ${b.top}V${b.height-b.bottom}" stroke="var(--muted)" stroke-dasharray="5 5" stroke-width="1" opacity=".65"/>`:'')+series.filter(([k])=>num(p[k])!==null).map(([key,,,color])=>`<circle cx="${b.x(p.time)}" cy="${(key==='weight'?b.yw:key==='temperature'?b.yt:b.y)(p[key])}" r="5" fill="${color}" stroke="none"/>`).join('');
}

function profileType(p) {
  const types = {espresso:['浓缩','Espresso'],pourover:['滤泡','Filter'],cleaning:['清洁','Cleaning'],manual:['手动','Manual']};
  return (types[p?.beverage_type] || [p?.beverage_type || '—',p?.beverage_type || '—'])[s.language === 'zh' ? 0 : 1];
}
function profileSummary(entry) {
  const p = profileOf(entry);
  return `${fmt(selectedProfileContext(entry,s.workflow?.context).targetYield)} g · ${fmt(p?.steps?.[0]?.temperature)} °C · ${p?.steps?.length ? `${p.steps.length} ${t("steps")}` : t("apiInvalidProfile")}`;
}
function exitSummary(exit) {
  const fields = { pressure: ["压力", "Pressure", "bar"], flow: ["流量", "Flow", "mL/s"] };
  const field = fields[exit?.type];
  const condition = {over:["高于", "above"],under:["低于", "below"]}[exit?.condition];
  if (!field || !condition) return s.language === "zh" ? "切段条件未识别" : "Unrecognized exit condition";
  const lang = s.language === "zh" ? 0 : 1;
  return `${lang === 0 ? "切段：" : "Exit: "}${field[lang]} ${condition[lang]} ${fmt(exit.value)} ${field[2]}`;
}
function stepMarkup(profile) {
  return `<ol class="step-list">${(profile?.steps ?? []).map((step, index) => `<li><span>${index + 1}</span><div><strong>${escapeHTML(stageLabel(step.name,s.language) || `${index + 1}`)}</strong><small>${t(step.pump === "pressure" ? "pressureMode" : "flowMode")} ${fmt(step[step.pump], 2)} ${step.pump === "pressure" ? "bar" : "mL/s"} · ${fmt(step.temperature)} °C · ${t(step.sensor === "water" ? "waterSensor" : "coffeeSensor")}<br>${t("maxTime")} ${fmt(step.seconds)} s${num(step.weight) > 0 ? ` · ${t("exitWeight")} ${fmt(step.weight)} g` : ""}${step.exit ? ` · ${escapeHTML(exitSummary(step.exit))}` : ""}${num(step.limiter?.value) > 0 ? ` · ${fmt(step.limiter.value)} ${step.pump === "pressure" ? "mL/s" : "bar"} ${t("limit")}` : ""}</small></div></li>`).join("")}</ol>`;
}
async function openProfiles() {
  if (running() || s.busy) return;
  const sequence = s.profileDialogSequence = (s.profileDialogSequence ?? 0) + 1;
  const currentEntry = () => s.profiles.find(e => e.id === s.profileIdentity && e.visibility !== "hidden") ?? null;
  s.selectedProfileUnavailable = false;
  s.selectedProfile = currentEntry();
  const initialSelection = s.selectedProfile;
  const selectionRevision = s.profileSelectionRevision ?? 0;
  // The current profile may not be a favorite. Always make it visible on entry.
  s.favoriteOnly = false;
  $("profileSearch").value = "";
  openDialog("profileDialog");
  globalThis.window?.profileLibrary?.open();
  renderProfiles();
  scrollSelectedProfile(sequence);
  const results = await Promise.allSettled([loadFavorites(), refreshProfileLibrary(), refreshHistory(false)]);
  if (s.modal === "profileDialog" && sequence === s.profileDialogSequence) {
    const untouched = (s.profileSelectionRevision ?? 0) === selectionRevision && s.selectedProfile === initialSelection;
    if (untouched) s.selectedProfile = currentEntry();
    else if (results[1].status === "fulfilled" && s.selectedProfile) {
      const selectedId = s.selectedProfile.id;
      s.selectedProfile = s.profiles.find(e => e.id === selectedId && e.visibility !== "hidden") ?? null;
      s.selectedProfileUnavailable = !s.selectedProfile;
    }
    if (results[1].status === "rejected") toast(explainError(results[1].reason), true);
    renderProfiles();
    if (untouched && !$("profileSearch").value.trim()) scrollSelectedProfile(sequence);
  }
}
function scrollSelectedProfile(sequence) {
  requestAnimationFrame(() => {
    if (s.modal === "profileDialog" && sequence === s.profileDialogSequence)
      $("profileList").querySelector(".profile-item.selected")?.scrollIntoView({block:"nearest"});
  });
}
function renderProfiles() {
  if (globalThis.window?.profileLibrary && s.modal === "profileDialog") { window.profileLibrary.refresh(); return; }
  const search = $("profileSearch").value.trim().toLocaleLowerCase();
  const entries = s.profiles.filter(
    (e) =>
      e.visibility !== "hidden" &&
      (!s.favoriteOnly || s.favorites.includes(e.id)) &&
      (profileOf(e)?.title ?? "").toLocaleLowerCase().includes(search),
  );
  $("profileList").innerHTML =
    `<div class="profile-filters"><button data-filter="all" class="${!s.favoriteOnly ? "active" : ""}">${t("allProfiles")}</button><button data-filter="favorites" class="${s.favoriteOnly ? "active" : ""}">☆ ${t("favorites")}</button><button data-online-profiles="official">${s.language==='zh'?'更多':'More'}</button></div>` +
    (entries.length
      ? entries
          .map(
            (e) =>
              `<button class="profile-item ${s.selectedProfile?.id === e.id ? "selected" : ""}" data-profile-id="${escapeHTML(e.id)}"><strong><span class="profile-item-name" title="${escapeHTML(profileOf(e).title)}">${s.favorites.includes(e.id) ? "★ " : ""}${escapeHTML(profileOf(e).title)}</span>${s.profileIdentity === e.id ? `<small>${s.language === "zh" ? "当前使用" : "In use"}</small>` : ""}</strong><small>${profileSummary(e)} · ${escapeHTML(profileType(profileOf(e)))}</small></button>`,
          )
          .join("")
      : `<div class="empty-message">${t(s.favoriteOnly ? "noFavorites" : "noProfiles")}</div>`);
  renderProfilePreview();
}
function renderProfilePreview() {
  if (globalThis.window?.profileLibrary && s.modal === "profileDialog") { window.profileLibrary.refresh(); return; }
  const entry = s.selectedProfile,
    p = profileOf(entry);
  $("applyProfile").disabled = !p?.steps?.length || !editable() || dirty() || hotWaterDirty() || !!s.workflowConflict;
  $("profileSelectionNote").textContent = s.workflowConflict
    ? t(s.workflowConflictReason || "workflowConflictNotice") : dirty() || hotWaterDirty() ? t("draftBeforeProfileChange") : s.selectedProfileUnavailable ? t("profileNoLongerAvailable") : "";
  if (!p) {
    $("profilePreview").innerHTML =
      `<div class="empty-message">${t("choosePreview")}</div>`;
    return;
  }
  const context = selectedProfileContext(entry,s.workflow?.context);
  const previewValues = [
    [context.targetDoseWeight, 'g', t('dose')],
    [context.targetYield, 'g', t('yieldTarget')],
    [p.steps?.[0]?.temperature, '°C', t('temperature')],
  ];
  $("profilePreview").innerHTML =
    `<p class="preview-eyebrow">${s.language === 'zh' ? '方案预览' : 'Profile preview'}</p>
    <div class="preview-heading"><h3 class="${p.title?.length > 25 ? 'long-name' : ''}">${escapeHTML(p.title)}</h3><button id="favoriteProfile" class="favorite-star" aria-label="${t(s.favorites.includes(entry.id) ? "unfavorite" : "favorite")}">${s.favorites.includes(entry.id) ? "★" : "☆"}</button></div>
    <p>${escapeHTML(profileType(p))}</p><div class="preview-recipe-values">${previewValues.map(([value, unit, label]) => `<div><strong>${fmt(value)}</strong><small>${unit}</small><span>${label}</span></div>`).join('')}</div>
    ${!p.steps?.length ? `<p class="empty-message" role="alert">${t("apiInvalidProfile")}</p>` : ""}
    <div class="mini-chart"><svg id="profileMiniChart" aria-label="${t("profileOverview")}"></svg></div><div class="preview-chart-legend"><span><i class="pressure-sample"></i>bar</span><span><i class="flow-sample"></i>mL/s</span><span><i class="temperature-sample"></i>°C</span><span>${s.language === "zh" ? "分段目标" : "Stage targets"}</span></div>
    <details class="profile-step-details"><summary>${s.language === 'zh' ? '查看分段' : 'View stages'}</summary>${stepMarkup(p)}${p.notes ? `<p class="description">${escapeHTML(p.notes)}</p>` : ''}</details>`;
  requestAnimationFrame(() => {
    if ($("profileMiniChart"))
      plot($("profileMiniChart"), plannedPoints(p), { preview: true });
  });
  $("favoriteProfile").onclick = () => toggleFavorite(entry.id);
}
async function loadFavorites() {
  const source=client;
  const sequence=s.favoritesReadSequence=(s.favoritesReadSequence??0)+1;
  try {
    const value = await source.get("/store/thiscup/favorites");
    if(source!==client || sequence!==s.favoritesReadSequence || s.favoriteBusy)return;
    s.favorites = Array.isArray(value)
      ? value.filter((x) => typeof x === "string")
      : [];
  } catch {
    if(source===client && sequence===s.favoritesReadSequence && s.modal==="profileDialog")toast(t("loadError"),true);
  }
}
async function toggleFavorite(id) {
  if (s.favoriteBusy) return;
  const owner=client;
  s.favoriteBusy = true;
  s.favoritesReadSequence=(s.favoritesReadSequence??0)+1;
  // Keep the user's displayed add/remove intent, but merge it into a fresh read.
  // Native store writes have no compare-and-set; simultaneous writes can still race.
  const add = !s.favorites.includes(id);
  try {
    const stored = await owner.get("/store/thiscup/favorites");
    if (owner!==client) return;
    const current = stored === null ? [] : stored;
    if (!Array.isArray(current) || current.some((value) => typeof value !== "string"))
      throw new Error(t("loadError"));
    const next = add ? [...new Set([...current, id])] : current.filter((value) => value !== id);
    await owner.post("/store/thiscup/favorites", next);
    if (owner!==client) return;
    const read = await owner.get("/store/thiscup/favorites");
    if (owner!==client) return;
    if (!Array.isArray(read)) throw new Error(t("loadError"));
    s.favorites = read;
    renderProfiles();
    if (JSON.stringify([...new Set(read)].sort()) !== JSON.stringify([...new Set(next)].sort()))
      throw new Error(t("favoriteReadbackMismatch"));
    toast(t("favoriteSaved"));
  } catch (error) {
    if(owner===client) toast(explainError(error), true);
  } finally {
    if(owner===client) s.favoriteBusy = false;
  }
}
async function applyLibraryProfile(entry) {
  const latest=s.profiles.find(e=>e.id===entry?.id&&e.visibility!=="hidden");
  if(!latest||!editable()||dirty()||hotWaterDirty()||s.workflowConflict){toast(s.language==='zh'?'当前无法切换，请先核对连接、制作状态和未保存调整。':'Cannot switch profiles. Check connection, machine state and unsaved edits.',true);return;}
  s.selectedProfile=latest;await applyProfile();
}
async function applyProfile() {
  if (!s.selectedProfile) return;
  if (s.workflowConflict || dirty() || hotWaterDirty()) {
    status(t(s.workflowConflict ? s.workflowConflictReason || "workflowConflictNotice" : "draftBeforeProfileChange"), true);
    return;
  }
  const selected = clone(s.selectedProfile);
  const expected = clone(s.workflow);
  const ok = await withWrite(async () => {
    let workflow;
    try {
      workflow = await client.selectProfile(selected, expected);
    } catch (error) {
      if (error?.code === "workflowConflictNotice") {
        markWorkflowConflict(error.details?.readback);
        throw new Error(t("workflowConflictNotice"));
      }
      throw error;
    }
    setWorkflow(workflow, { force: true, profileIdentity: selected.id });
  }, t("applied"));
  if (ok) {s.mode="ready";closeDialog();}
}
function openDetails() {
  if (!s.draft?.profile) return;
  const p = s.draft.profile,
    v = viewOf(s.draft);
  $("detailContent").innerHTML =
    `<h3>${escapeHTML(p.title)}</h3><table class="data-table"><tr><td>${t("dose")}</td><td>${fmt(v.dose)} g</td></tr><tr><td>${t("yieldTarget")}</td><td>${fmt(v.target)} g</td></tr><tr><td>${t("ratio")}</td><td>${v.dose > 0 && v.target > 0 ? `1 : ${fmt(v.target / v.dose, 2)}` : "—"}</td></tr></table>${stepMarkup(p)}${p.notes ? `<p class="description">${escapeHTML(p.notes)}</p>` : ""}`;
  openDialog("detailDialog");
}
function openSave() {
  if (!editable()) return;
  $("saveName").value = `${s.draft.profile.title} · ${t("newProfile")}`;
  $("saveError").textContent = "";
  openDialog("saveDialog");
}
async function saveAs() {
  const title = $("saveName").value.trim();
  if (!title) {
    $("saveError").textContent = t("nameRequired");
    return;
  }
  if (s.profiles.some((e) => profileOf(e)?.title === title)) {
    $("saveError").textContent = t("duplicateName");
    return;
  }
  const profile = clone(s.draft.profile);
  profile.title = title;
  if (resolveProfileIdentity(profile, s.profiles)) {
    $("saveError").textContent = t("sameExecutionExists");
    return;
  }
  const ok = await withWrite(async () => {
    const saved = await client.saveProfile({
      profile,
      metadata: {
        thisCupContext: {
          targetDoseWeight: s.draft.context.targetDoseWeight,
          targetYield: s.draft.context.targetYield,
        },
      },
    });
    const context = await client.loadContext();
    s.profiles = context.profiles ?? s.profiles;
    const record = s.profiles.find((entry) => entry.id === saved?.id);
    if (!record || record.profile?.title !== title ||
        profileExecutionKey(record.profile) !== profileExecutionKey(profile) ||
        record.metadata?.thisCupContext?.targetDoseWeight !== s.draft.context.targetDoseWeight ||
        record.metadata?.thisCupContext?.targetYield !== s.draft.context.targetYield) {
      throw new Error(t("saveReadbackMismatch"));
    }
  }, t("saved"));
  if (ok) closeDialog();
}
function shotDate(value, short = false) {
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleString(
        s.language === "zh" ? "zh-CN" : "en-GB",
        short
          ? {
              month: "2-digit",
              day: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            }
          : {
              year: "numeric",
              month: "2-digit",
              day: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            },
      );
}
function shotYield(shot) {
  if (num(shot?.annotations?.actualYield) !== null)
    return num(shot.annotations.actualYield);
  const samples = shot?.measurements ?? [];
  for (let i = samples.length - 1; i >= 0; i--)
    if (num(samples[i].scale?.weight) !== null)
      return num(samples[i].scale.weight);
  return null;
}
async function refreshHistory(show = true) {
  if (show) $("historyMessage").textContent = t("historyLoad");
  const historyClient = client, generation = s.runGeneration;
  try {
    const result = await historyClient.history();
    if (historyClient !== client || generation !== s.runGeneration) return;
    s.history = Array.isArray(result) ? result : (result?.items ?? []);
    s.historyHasMore = s.history.length === 50;
    // List entries are summaries; never replace this cup's full record.
    if (s.history[0] && s.lastShot?.id !== s.runId && (!s.lastShot || s.lastShot.id !== s.history[0].id))
      s.lastShot = s.history[0];
    if (show) renderHistoryList();
    $("historyMessage").textContent = "";
    render();
  } catch (error) {
    if (historyClient !== client || generation !== s.runGeneration) return;
    $("historyMessage").textContent = explainError(error);
    if (show) toast(explainError(error), true);
  }
}
async function openHistory(id = null, refreshing = false) {
  const sequence = ++s.historySequence;
  s.selectedShot = null;
  openDialog("historyDialog");
  $("historyDetail").innerHTML =
    `<div class="empty-message">${t("historySelect")}</div>`;
  renderHistoryList();
  await refreshHistory(true);
  if (sequence !== s.historySequence || s.modal !== "historyDialog") return;
  if (id && refreshing && !s.history.some(shot => shot.id === id)) return;
  if (id) selectShot(id);
  else if (s.history.length) selectShot(s.history[0].id);
}
function renderHistoryList() {
  $("historyList").innerHTML = s.history.length
    ? s.history
        .map(
          (shot) =>
            `<button class="history-item ${s.selectedShot?.id === shot.id ? "selected" : ""}" data-shot-id="${escapeHTML(shot.id)}"><small>${shotDate(shot.timestamp)}</small><strong>${escapeHTML(shot.workflow?.profile?.title || shot.workflow?.name || shot.id)}</strong><small>${fmt(shot.workflow?.context?.targetDoseWeight)} → ${fmt(shotYield(shot))} g</small></button>`,
        )
        .join("")
    : `<div class="empty-message">${t("noHistory")}</div>`;
  if (s.historyHasMore) {
    const more = document.createElement("button");
    more.className = "text-button";
    more.textContent = t("moreHistory");
    more.onclick = loadMoreHistory;
    $("historyList").append(more);
  }
}
async function selectShot(id) {
  const sourceClient = client;
  const sequence = ++s.historySequence;
  $("historyDetail").innerHTML =
    `<div class="empty-message">${t("loading")}</div>`;
  try {
    const shot = await sourceClient.shot(id);
    if (sourceClient !== client || sequence !== s.historySequence) return;
    s.selectedShot = shot;
    s.comparison = null;
    renderHistoryList();
    renderShotDetail();
  } catch (error) {
    if (sourceClient !== client || sequence !== s.historySequence) return;
    $("historyDetail").innerHTML =
      `<div class="empty-message">${escapeHTML(explainError(error))}<br><button id="shotRetry" class="text-button">${t("retry")}</button></div>`;
    $("shotRetry").onclick = () => selectShot(id);
  }
}
function chartLegend() {
  const labels = s.language === 'zh' ? ['压力 · bar','流速 · mL/s','咖啡温度 · °C','杯流 · g/s','杯重 · g','目标 / 限制'] : ['Pressure · bar','Flow · mL/s','Coffee temp · °C','Cup flow · g/s','Weight · g','Target / limit'];
  return `<div class="history-chart-legend">${['pressure','flow','temperature','weight','cupweight','target'].map((key,i)=>`<span><i class="${key}-color"></i>${labels[i]}</span>`).join('')}</div>`;
}
function renderShotDetail() {
  const shot = s.selectedShot;
  if (!shot) return;
  const points = pointsOf(shot),
    yieldG = shotYield(shot),
    enjoyment = num(shot.annotations?.enjoyment);
  $("historyDetail").innerHTML =
    `<h3>${escapeHTML(shot.workflow?.profile?.title || shot.workflow?.name || shot.id)}</h3><div class="history-date">${shotDate(shot.timestamp)}</div><div class="history-metrics"><div><small>${t("doseActual")}</small><strong>${fmt(shot.annotations?.actualDoseWeight ?? shot.workflow?.context?.targetDoseWeight)} <small>g</small></strong></div><div><small>${t("yieldActual")}</small><strong>${fmt(yieldG)} <small>g</small></strong></div><div><small>${t("duration")}</small><strong>${fmt(points.at(-1)?.time)} <small>s</small></strong></div></div><div class="mini-chart"><svg id="historyChart"></svg></div>${chartLegend()}${!points.length ? `<p class="empty-message">${t("noMeasurements")}</p>` : ""}<button class="text-button" id="compareShot">${t(s.comparison ? "clearCompare" : "compare")}</button><div class="history-compare-caption">${s.comparison ? `${t("compareCaption")} · ${shotDate(s.comparison.timestamp, true)} · ${escapeHTML(s.comparison.workflow?.profile?.title ?? "")}` : ""}</div><div class="shot-review"><label for="enjoyment">${t("rating")} <span id="ratingValue">${enjoyment === null ? t("ratingUnset") : `${fmt(enjoyment)} / 10`}</span></label><input type="range" id="enjoyment" min="0" max="10" step=".5" value="${enjoyment ?? 5}" data-touched="false"><textarea id="tastingNotes" rows="2" maxlength="4000" placeholder="${t("tastingNotes")}">${escapeHTML(shot.annotations?.espressoNotes ?? "")}</textarea><button id="saveReview" class="button secondary">${t("saveRating")}</button></div>`;
  requestAnimationFrame(() => {
    const svg=$("historyChart");
    if (svg) {
      const comparison=s.comparison ? pointsOf(s.comparison) : [];
      const box=plot(svg, points, {comparison});
      const output=document.createElement('div');output.className='history-cursor-reading';svg.parentElement.after(output);
      svg.onpointermove=event=>{
        if(!points.length||!box)return;
        const rect=svg.getBoundingClientRect();
        const time=((event.clientX-rect.left)*box.width/rect.width-box.left)/(box.width-box.left-box.right)*box.maxTime;
        const nearest=series=>series.reduce((a,b)=>Math.abs(b.time-time)<Math.abs(a.time-time)?b:a,series[0]);
        const current=nearest(points);
        const reading=p=>`${fmt(p.time)} s · ${fmt(p.pressure)} bar · ${fmt(p.flow)} mL/s · ${fmt(p.temperature)} °C · ${fmt(p.scaleFlow)} g/s · ${fmt(p.weight)} g`;
        output.textContent=(s.language==='zh'?'本杯：':'This shot: ')+reading(current)+(comparison.length?(s.language==='zh'?' ｜ 对比杯：':' | Comparison: ')+reading(nearest(comparison)):'');
        svg.querySelector('.chart-cursor').innerHTML=`<path d="M${box.x(current.time)} ${box.top}V${box.height-box.bottom}" stroke="var(--muted)" stroke-dasharray="4 4"/>`;
      };
      svg.onpointerdown=svg.onpointermove;
      svg.style.touchAction='none';
    }
  });
  $("enjoyment").oninput = (e) => {
    e.target.dataset.touched = "true";
    $("ratingValue").textContent = `${e.target.value} / 10`;
  };
  $("saveReview").onclick = saveReview;
  $("compareShot").onclick = compareShot;
}
async function saveReview() {
  const sourceClient=client, sequence=s.historySequence;
  const shot = s.selectedShot, id = shot?.id;
  if (!id) return;
  const annotations = { espressoNotes: $("tastingNotes").value };
  if ($("enjoyment").dataset.touched === "true")
    annotations.enjoyment = Number($("enjoyment").value);
  const save = $("saveReview");
  const sameService = () => client === sourceClient ||
    (sourceClient.baseUrl && sourceClient.baseUrl === client?.baseUrl);
  const current = () => sourceClient===client && sequence===s.historySequence && s.selectedShot===shot && $("saveReview")===save;
  const controls=[save,$("tastingNotes"),$("enjoyment"),$("compareShot")];
  controls.forEach(el=>el.disabled=true);
  s.reviewWrites = (s.reviewWrites ?? 0) + 1;
  try {
    const latest=await sourceClient.shot(id);
    if(!current())return;
    if(latest?.id!==id)throw new Error(t("loadError"));
    for(const key of Object.keys(annotations))if((latest.annotations?.[key]??null)!==(shot.annotations?.[key]??null))throw new Error(s.language==='zh'?'评价已在其他页面修改，请重新打开':'Notes changed elsewhere. Reopen this shot.');
    await sourceClient.put(`/shots/${enc(id)}`, { annotations });
    // A confirmed save belongs to the original shot even after navigating away.
    if (!sameService()) return;
    const read = await client.shot(id);
    if (!sameService()) return;
    if(read?.id!==id || Object.entries(annotations).some(([k,v])=>read.annotations?.[k]!==v))
      throw new Error(s.language==="zh"?"保存结果未确认，请核对评价":"Could not confirm saved review");
    void cupReporter?.enqueue(read,{type:'assessment_saved',client}).catch(()=>{});
    if(!current())return;
    s.selectedShot=read;
    renderShotDetail();
    toast(t("ratingSaved"));
  } catch (error) {
    if(current()) toast(explainError(error), true);
  } finally {
    s.reviewWrites--;
    controls.forEach(el=>el.disabled=false);
  }
}
async function compareShot() {
  const sourceClient=client, selectedId=s.selectedShot?.id;
  const button=$("compareShot");
  const redraw=()=>{
    const note=$("tastingNotes").value, rating=$("enjoyment");
    renderShotDetail();
    $("tastingNotes").value=note;
    if(rating.dataset.touched==="true"){
      $("enjoyment").value=rating.value;
      $("enjoyment").dispatchEvent(new Event("input"));
    }
  };
  if (s.comparison) {
    s.comparison = null;
    redraw();
    return;
  }
  const index = s.history.findIndex((x) => x.id === s.selectedShot?.id),
    previous = index >= 0 ? s.history[index + 1] : null;
  if (!previous) {
    toast(t("noCompare"));
    return;
  }
  try {
    const comparison = await sourceClient.shot(previous.id);
    if(button!==$("compareShot") || button.disabled || sourceClient!==client || selectedId!==s.selectedShot?.id)return;
    s.comparison=comparison;
    redraw();
  } catch (error) {
    toast(explainError(error), true);
  }
}
function renderHotWater() {
  const button = $("hotWaterButton");
  if (!button) return;
  const applied = s.workflow?.hotWaterData;
  $("hotWaterSummary").textContent =
    `${fmt(applied?.targetTemperature)}°C · ${fmt(applied?.volume)} ${hotWaterUnit()}`;
  button.disabled = !applied || running() || s.busy || !!s.modal;
  if (!s.hotWaterDraft) return;
  const values = {
    targetTemperature: "hotWaterTemperature",
    volume: "hotWaterAmount",
    duration: "hotWaterDuration",
    flow: "hotWaterFlow",
  };
  Object.entries(values).forEach(([field, id]) => {
    $(id).textContent = fmt(s.hotWaterDraft[field]);
  });
  const modeChanged = s.hotWaterDraftByWeight !== undefined && s.hotWaterDraftByWeight !== hotWaterUsesWeight();
  if (modeChanged) { s.hotWaterMessage = t('hotWaterModeChanged'); s.hotWaterError = true; }
  $("hotWaterUnit").textContent = s.hotWaterDraftByWeight ? 'g' : 'mL';
  $("hotWaterMode").textContent = t(
    hotWaterUsesWeight() ? "hotWaterByWeight" : "hotWaterByVolume",
  );
  document.querySelectorAll("[data-hot-water-edit]").forEach((item) => {
    const field = item.dataset.hotWaterEdit;
    item.disabled =
      !editable() || s.hotWaterPolicyPending || num(s.hotWaterDraft[field]) === null;
    item.classList.toggle("dirty", s.hotWaterDraft[field] !== applied?.[field]);
  });
  $("hotWaterApply").disabled =
    !editable() || !hotWaterDirty() || s.workflowConflict || s.hotWaterPolicyPending || modeChanged;
  $("hotWaterReset").disabled =
    !editable() || (!hotWaterDirty() && !s.workflowConflict);
  $("hotWaterReset").textContent = t(s.workflowConflict ? "reloadRecipe" : "discard");
  $("hotWaterStart").hidden = !canStartFromScreen();
  $("hotWaterStart").disabled =
    !editable() ||
    machineState() !== "idle" ||
    hotWaterDirty() ||
    s.workflowConflict ||
    s.hotWaterPolicyPending;
  setGroupHeadHint($("hotWaterStartHint"),
    canStartFromScreen() ? "" : t("hotWaterPhysicalStart"), "water");
  $("hotWaterMessage").textContent = s.workflowConflict
    ? t(s.workflowConflictReason || "workflowConflictNotice")
    : s.hotWaterPolicyPending
      ? t("loading")
      : s.hotWaterMessage || "";
  $("hotWaterMessage").classList.toggle(
    "error",
    !!s.workflowConflict || !!s.hotWaterError,
  );
  if (s.modal === "keypadDialog" && s.keyReturn === "hotWaterDialog")
    renderKeypad();
}
async function openHotWater() {
  if (!s.workflow?.hotWaterData || running() || s.busy) return;
  const sequence = (s.hotWaterSequence ?? 0) + 1;
  s.hotWaterSequence = sequence;
  s.hotWaterDraft = clone(s.draft?.hotWaterData ?? s.workflow.hotWaterData);
  s.hotWaterDraftByWeight = hotWaterUsesWeight();
  s.hotWaterMessage = "";
  s.hotWaterError = false;
  s.hotWaterPolicyPending = true;
  $("hotWaterMore").open = false;
  openDialog("hotWaterDialog");
  try {
    const settings = await client.get("/settings");
    if (sequence === s.hotWaterSequence) s.settings = settings;
  } catch (error) {
    if (sequence === s.hotWaterSequence) {
      s.hotWaterMessage = explainError(error);
      s.hotWaterError = true;
    }
  } finally {
    if (sequence === s.hotWaterSequence) {
      s.hotWaterPolicyPending = false;
      renderHotWater();
    }
  }
}
function setHotWaterParam(key, value) {
  if (!editable() || !s.hotWaterDraft) return;
  const spec = parameterSpec(key);
  const [group, field] = key.split(".");
  if (
    group !== "hotWaterData" ||
    !spec ||
    !(field in s.hotWaterDraft) ||
    !Number.isFinite(value) ||
    value < spec.min ||
    value > spec.max
  )
    throw new Error(t("invalidValue"));
  if (spec.step === 1 && !Number.isInteger(value)) throw new Error(t("integerOnly"));
  s.hotWaterDraft[field] = value;
  s.hotWaterMessage = "";
  s.hotWaterError = false;
  renderHotWater();
}
async function applyHotWater() {
  if (!hotWaterDirty() || s.workflowConflict || s.hotWaterPolicyPending) return;
  const expected = clone(s.workflow);
  const requested = clone(expected);
  requested.hotWaterData = clone(s.hotWaterDraft);
  const preservedDraft = clone(s.draft);
  const byWeight = s.hotWaterDraftByWeight;
  if (byWeight !== hotWaterUsesWeight()) { toast(t("hotWaterModeChanged"),true); return; }
  const ok = await withWrite(async () => {
    const settings = await client.get("/settings");
    s.settings = settings;
    if (hotWaterUsesWeight(settings) !== byWeight)
      throw new Error(t("hotWaterModeChanged"));
    const current = await client.get("/workflow");
    if (JSON.stringify(current) !== JSON.stringify(expected)) {
      markWorkflowConflict(current);
      throw new Error(t("workflowConflictNotice"));
    }
    let read;
    try {
      read = await client.saveWorkflow(requested, expected);
    } catch (error) {
      if (error?.code === "workflowConflictNotice") {
        s.workflowConflict = true;
        throw new Error(t("workflowConflictNotice"));
      }
      throw error;
    }
    s.workflowRevision = (s.workflowRevision ?? 0) + 1;
    s.workflow = clone(read);
    s.draft = rebaseWorkflowDraft(expected, preservedDraft, read);
    s.draft.hotWaterData = clone(read.hotWaterData);
    s.hotWaterDraft = clone(read.hotWaterData);
    s.externalWorkflow = null;
    s.workflowConflict = false;
    s.workflowConflictReason = null;
  }, t("hotWaterApplied"));
  s.hotWaterMessage = ok ? t("hotWaterApplied") : s.error || t("requestFailed");
  s.hotWaterError = !ok;
  render();
}
async function resetHotWater() {
  if (!editable()) return;
  if (s.workflowConflict) {
    await resetDraft();
    if (s.workflowConflict) return;
  }
  s.hotWaterDraft = clone(s.workflow.hotWaterData);
  s.hotWaterDraftByWeight = hotWaterUsesWeight();
  s.hotWaterMessage = "";
  s.hotWaterError = false;
  renderHotWater();
}
function canReturnToDashboard() {
  return (
    window.__DECENT_HOST__?.app === "decent.app" &&
    typeof window.decentApp?.exitToDashboard === "function"
  );
}
function updateDashboardExitButton() {
  const button = $("returnDashboard");
  const available = canReturnToDashboard();
  button.hidden = !available;
  button.disabled = !available;
}
function returnToDashboard() {
  if (!canReturnToDashboard()) {
    updateDashboardExitButton();
    return;
  }
  try {
    window.decentApp.exitToDashboard();
  } catch (error) {
    $("settingsError").textContent = explainError(error);
  }
}
function renderSettings() {
  updateDashboardExitButton();
  renderDisplaySettings();
  renderUsageSetting();
  renderSkinUpdateSetting();
  $("serverUrl").value = s.baseUrl;
  $("deviceDetails").innerHTML =
    `${t("version")} ${escapeHTML(s.info?.fullVersion ?? "—")}<br>${s.devices
      .filter((d) => d.state === "connected")
      .map((d) => escapeHTML(d.name))
      .join(" · ")}`;
  let aux = $("auxSettings");
  if (!aux) {
    aux = document.createElement("div");
    aux.id = "auxSettings";
    $("deviceDetails").before(aux);
  }
  aux.innerHTML =
    `<h3>${t("auxSettings")}</h3>` +
    [
      ["rinseData", "flush"],
      ["steamSettings", "steam"],
      ["hotWaterData", "hotwater"],
    ]
      .map(
        ([group, label]) =>
          `<section class="aux-setting-group"><h4>${t(label)}</h4><div>${Object.entries(
            auxiliarySpecs,
          )
            .filter(
              ([path]) =>
                path.startsWith(group + ".") &&
                num(s.draft?.[group]?.[path.split(".")[1]]) !== null,
            )
            .map(
              ([path, spec]) =>
                `<button class="setting-value" data-aux-edit="${path}" ${!editable() ? "disabled" : ""}><span>${t(spec.label)}</span><strong>${fmt(getParam(path))}<small>${parameterSpec(path).unit}</small></strong></button>`,
            )
            .join("")}</div></section>`,
      )
      .join("") +
    `<button id="applyAux" class="button primary" ${!editable() || !dirty() || s.workflowConflict ? "disabled" : ""}>${s.language === "zh" ? "应用已修改参数" : "Apply changes"}</button>`;
  addSettingsExtras();
  $("auxSettings")
    .querySelectorAll("[data-aux-edit]")
    .forEach((b) => (b.onclick = () => openKeypad(b.dataset.auxEdit)));
  $("applyAux").onclick = async () => {
    await applyDraft();
    renderSettings();
  };
}
function renderUsageSetting() {
  const enabled=usageReporter?.enabled===true;
  $('usageEnabled').setAttribute('aria-checked',String(enabled));
  $('usageEnabled').textContent=t(enabled?'settingOn':'settingOff');
  $('usageStatus').textContent=s.usageUnsaved?t('usageUnsaved'):'';
}
function renderSkinUpdateSetting() {
  const value=skinUpdater?.status ?? {phase:'disabled',enabled:false,chinaMirror:true};
  const labels={
    available:value.enabled?'updateAvailable':'updateAvailableOff',disabled:'updateDisabled',
    waiting:'updateWaiting',scheduled:'updateScheduled',checking:'updateChecking',installing:'updateInstalling',
    awaiting_confirmation:value.recoverable?(value.enabled?'updateMissing':'updateLegacyVerify'):value.legacyConflict?(value.enabled?'updateLegacyBusy':'updateLegacyVerify'):'updateConfirming',
    reload_pending:'updateReload',current:'updateCurrent',error:'updateError',unsupported:'updateUnsupported',
    pairing_required:'updatePairRequired',storage_error:'updateStorageError',stable_required:'updateStableRequired'
  };
  $('skinUpdateLegacyRelease').hidden=!((value.legacyConflict||value.recoverable)&&!value.enabled&&isUsageEnvironment(skinUpdateContext()));
  $('skinUpdateEnabled').setAttribute('aria-checked',String(value.enabled));
  $('skinUpdateEnabled').textContent=t(value.enabled?'settingOn':'settingOff');
  $('skinCurrentVersion').textContent='OneCup · '+t('currentSkinVersion')+' '+SKIN_VERSION;
  $('chinaMirrorEnabled').setAttribute('aria-checked',String(value.chinaMirror===true));
  $('chinaMirrorEnabled').textContent=t(value.chinaMirror?'settingOn':'settingOff');
  $('chinaMirrorHelp').textContent=t(value.mirrorPreferenceSaved===false?'chinaMirrorUnsaved':'chinaMirrorHelp');
  $('chinaMirrorEnabled').disabled=['installing','awaiting_confirmation','reload_pending'].includes(value.phase);
  const pairVisible=Boolean(value.enabled && isUsageEnvironment(skinUpdateContext()));
  $('skinUpdatePair').hidden=!pairVisible;
  if(!pairVisible)s.skinPairNotice=null;
  const pairHelp=$('skinPairHelp');
  if(pairHelp){pairHelp.hidden=!pairVisible||!s.skinPairNotice;pairHelp.textContent=pairVisible&&s.skinPairNotice?t(s.skinPairNotice):'';}
  $('skinUpdateCheck').disabled=['checking','installing','reload_pending'].includes(value.phase);
  $('skinUpdateStatus').textContent=t(labels[value.phase]??'updateWaiting')+(value.version?' · '+value.version:'')+(value.preferenceSaved===false&&value.phase!=='storage_error'?' '+t('updatePreferenceUnsaved'):'')+(['checking','current','available','error'].includes(value.phase)&&value.source?' · '+(value.source==='china'?'China / Gitee':value.fallback?'GitHub（'+(s.language==='zh'?'已回退':'fallback')+'）':'GitHub'):'');
  const issue=cupReporter?.pendingIssue;
  if(issue){
    const reasons={
      history:issue.backedUp?["历史暂不可读，已在本机保留待补记录","History unavailable, backed up locally"]:["历史暂不可读","History unavailable"],
      storage:["请检查本机存储","Check local storage"],source:["请切回原服务器","Reconnect to original server"],
      too_large:["记录过大，已保留在本机","Record too large. Kept on this device."],
      conflict:["记录冲突，已保留在本机","Record conflict. Kept on this device."],
      invalid:["未被接收，已保留在本机","Record rejected. Kept on this device."],
      retry:["暂时失败，等待重试","Waiting to retry"]};
    $('skinUpdateStatus').textContent+=' · '+(s.language==='zh'?'待补记录 ':'Pending shot ')+(issue.shotId??'—')+' · '+(reasons[issue.reason]??reasons.retry)[s.language==='zh'?0:1];
  }
}
function skinUpdateContext() {
  const grinder=client?.grinder?.cachedState;
  // Losing the plugin cannot acknowledge an outstanding operation. A device
  // last confirmed idle may disconnect without blocking updates indefinitely.
  const idleDisconnect = !grinder?.connected && grinder?.observationReason === 'device_disconnected' &&
    s.grinderIdleDeviceId != null && grinder.deviceId === s.grinderIdleDeviceId;
  const grinderBusy = Boolean(s.grinderOperationPending || grinder?.busy || grinder?.operation ||
    grinder?.grind || grinder?.state === 'grinding' || (grinder?.available !== false &&
      ((!idleDisconnect && ['checking','unknown'].includes(grinder?.observation)) ||
       (grinder?.connected && grinder.state !== 'idle'))));
  const dialog=[...document.querySelectorAll('.overlay:not([hidden]),[role="dialog"],[aria-modal="true"]')].some(el=>el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden');
  return {pageUrl:location.href,apiUrl:s.baseUrl,host:window.__DECENT_HOST__,connection:s.connection,settings:s.settings,machineState:machineState(),nativeCommit:s.info?.commit,
    busy:s.busy||Boolean(s.awaiting)||running()||Boolean(s.reviewWrites)||cupReporter?.hasPendingLocal===true,
    canInstall:!s.skinUpdating&&!s.modal&&!dialog&&!s.stopPending&&!s.stopAwaiting&&!s.displayDirty&&!s.favoriteBusy&&!s.scaleBusy&&!s.scaleTareBusy&&!s.scaleTimerBusy&&!s.workflowConflict&&s.inventorySync?.status!=='pending'&&!grinderBusy&&!dirty()&&!hotWaterDirty()&&window.ceramicUI?.canAutoUpdate?.()===true};
}
let stopSettingsScrollFade = null;
function openSettings() {
  s.usageUnsaved = false;
  renderSettings();
  $("settingsError").textContent = "";
  openDialog("settingsDialog");
  const content = $("settingsDialog")?.querySelector(".dialog-content");
  if (content && !stopSettingsScrollFade) stopSettingsScrollFade = observeScrollFade(content);
  else if (content) updateScrollFade(content);
  displayManager?.refresh();
}

function renderDisplaySettings() {
  const state = s.displaySettings ?? {ready:false,preferences:DEFAULT_DISPLAY_PREFERENCES};
  const draft = s.displayDraft ?? state.preferences;
  for (const [id,key] of [["activeBrightness","activeBrightness"],["sleepBrightness","sleepBrightness"]]) {
    $(id).value = draft[key];
    $(id).disabled = !state.ready || state.busy;
    $(id + "Value").textContent = draft[key] === 100 ? t("displaySystem") : `${draft[key]}%`;
  }
  $("rotationMinutes").value = draft.rotationMinutes;
  $("rotationMinutes").disabled = !state.ready || state.busy;
  $("saveDisplay").disabled = !state.ready || state.busy || !s.displayDirty;
  $("retryDisplay").hidden = !state.error;
  $("retryDisplay").disabled = Boolean(state.busy);
  const actual = state.display;
  $("displayActual").textContent = actual
    ? actual.platformSupported.brightness
      ? `${t("displayActual")}${actual.brightness === 100 ? t("displaySystem") : `${actual.brightness}%`} · ${t("displayRequested")}${actual.requestedBrightness === 100 ? t("displaySystem") : `${actual.requestedBrightness}%`}${actual.lowBatteryBrightnessActive ? ` · ${t("displayBatteryCap")}` : ""}`
      : t("displayUnsupported")
    : state.error ? "" : t("displayReading");
  $("displayMessage").textContent = state.error ? t(state.error) : s.displayDirty ? t("displayDraft") : state.message ? t(state.message) : t("displayShared");
  $("displayMessage").classList.toggle("error-text", Boolean(state.error));
}

// All hardware actions go through the shared Decaid client. UI state changes only on readback.
$("chooseProfile").onclick = openProfiles;
$("profileSearch").oninput = renderProfiles;
$("profileList").onclick = (e) => {
  const onlineEntry=e.target.closest('[data-online-profiles]');if(onlineEntry){window.onlineProfiles?.open(onlineEntry.dataset.onlineProfiles);return;}
  const filter = e.target.closest("[data-filter]");
  if (filter) {
    s.favoriteOnly = filter.dataset.filter === "favorites";
    renderProfiles();
    return;
  }
  const button = e.target.closest("[data-profile-id]");
  if (button) {
    s.selectedProfileUnavailable = false;
    s.profileSelectionRevision = (s.profileSelectionRevision ?? 0) + 1;
    s.selectedProfile = s.profiles.find(
      (p) => p.id === button.dataset.profileId,
    );
    renderProfiles();
  }
};
$("applyProfile").onclick = applyProfile;
$("parameters").onclick = (e) => {
  const edit = e.target.closest("[data-edit]");
  if (edit) {
    openKeypad(edit.dataset.edit);
    return;
  }
  const step = e.target.closest("[data-step]");
  if (step) {
    const [key, delta] = step.dataset.step.split(":");
    try {
      setParam(
        key,
        Math.round((getParam(key) + Number(delta) * paramSpec[key].step) * 10) /
          10,
      );
    } catch (error) {
      toast(explainError(error), true);
    }
  }
};
$("keypadKeys").onclick = (e) => {
  const button = e.target.closest("[data-key]");
  if (button) keypadInput(button.dataset.key);
};
$("keypadClear").onclick = () => {
  s.keyText = "";
  s.keyFresh = false;
  renderKeypad();
};
$("keypadDone").onclick = () => {
  try {
    const back = s.keyReturn;
    if(s.customNumber){const fn=s.customNumber;fn(Number(s.keyText));s.customNumber=null;s.keyReturn=null;closeDialog();if(back)openDialog(back);return;}
    if (back === "hotWaterDialog") setHotWaterParam(s.selectedKey, Number(s.keyText));
    else setParam(s.selectedKey, Number(s.keyText));
    s.keyReturn = null;
    closeDialog();
    if (back === "hotWaterDialog") openDialog("hotWaterDialog");
    else if (back==="settingsDialog") openSettings();
    else if(back)openDialog(back);
  } catch (error) {
    $("keypadError").textContent = explainError(error);
  }
};
$("applyDraft").onclick = applyDraft;
$("resetDraft").onclick = resetDraft;
$("saveProfile").onclick = openSave;
$("saveConfirm").onclick = saveAs;
$("profileDetails").onclick = openDetails;
$("chartDetails").onclick = () =>
  s.mode === "finished" && s.runId ? openHistory(s.runId) : openDetails();
$("startButton").onclick = () => sendCommand("espresso");
$("stopButton").onclick = () => sendCommand("stop");
$("hotWaterButton").onclick = openHotWater;
$("hotWaterApply").onclick = applyHotWater;
$("hotWaterReset").onclick = resetHotWater;
$("hotWaterStart").onclick = () => {
  if ($("hotWaterStart").disabled || !canStartFromScreen()) return;
  closeDialog();
  sendCommand("hotwater");
};
document.querySelectorAll("[data-hot-water-edit]").forEach((button) => {
  button.onclick = () => openKeypad(`hotWaterData.${button.dataset.hotWaterEdit}`);
});
document.querySelectorAll("[data-command]").forEach(
  (b) =>
    (b.onclick = () => {
      if (canStartFromScreen()) sendCommand(b.dataset.command);
      else {
        openSettings();
        const groups = {
          flush: "rinseData",
          steam: "steamSettings",
          hotwater: "hotWaterData",
        };
        const target = $("auxSettings").querySelector(
          `[data-aux-edit^="${groups[b.dataset.command]}."]`,
        );
        target?.scrollIntoView({ block: "center" });
        toast(t(b.dataset.command === "flush" ? "physicalFlush" : b.dataset.command === "steam" ? "physicalSteam" : "physicalHotWater"));
      }
    }),
);
$("powerButton").onclick = () =>
  sendCommand(machineState() === "sleeping" ? "wake" : "sleep");
$("tareButton").onclick = async () => {
  if ($("tareButton").disabled) return;
  const owner = client, id = owner.lastPrimaryScaleId;
  const current = () => owner === client && id === owner.lastPrimaryScaleId;
  s.scaleTareBusy = true;
  renderDevicesAndAmbient();
  try {
    await owner.tare(() => {
      const live = owner.connection;
      if (!current() || !id || !live.scaleConnected || live.scaleStale || live.scaleStreamConnected === false)
        throw new Error(t("scaleStale"));
    });
    if (current()) status(t("scaleTared"));
  } catch (error) {
    if (current()) toast(explainError(error), true);
  } finally {
    if (owner === client) {
      s.scaleTareBusy = false;
      renderDevicesAndAmbient();
    }
  }
};
$("historyButton").onclick = () => openHistory();
$("shotHistoryButton").onclick = () =>
  openHistory(document.body.dataset.ceramicScreen === "taste" ? s.runId : null);
$("lastShotButton").onclick = () =>
  openHistory((s.lastShot ?? s.history[0])?.id);
$("refreshHistory").onclick = () => leaveHistory(() => openHistory(s.selectedShot?.id, true));
$("historyList").onclick = (e) => {
  const b = e.target.closest("[data-shot-id]");
  if (b) leaveHistory(() => selectShot(b.dataset.shotId));
};
$("themeButton").onclick = $("settingsTheme").onclick = () =>
  setTheme(s.theme === "light" ? "dark" : "light");
$("languageButton").onclick = $("settingsLanguage").onclick = toggleLanguage;
$("settingsButton").onclick = $("connectionButton").onclick = openSettings;
$("skinUpdateEnabled").onclick = () => { skinUpdater?.setEnabled(!skinUpdater.enabled); renderSkinUpdateSetting(); };
$('skinUpdateLegacyRelease').onclick=async event=>{
  const button=event.currentTarget;
  button.disabled=true;
  try { if(!await skinUpdater.confirmLegacyIdle())toast(t('updateLegacyFailed'),true); }
  finally { button.disabled=false;renderSkinUpdateSetting(); }
};
$('skinUpdatePair').onclick=async()=>{
  try { await copyPairingPublicKey(skinUpdateContext()); s.skinPairNotice='updatePairHint'; }
  catch { s.skinPairNotice='updatePairCopyFailed'; }
  renderSkinUpdateSetting();
};
$("skinUpdateCheck").onclick = async () => {
  if(cupReporter?.pendingIssue){
    try { await cupReporter.flush({force:true}); } catch(error) { toast(explainError(error),true); }
    renderSkinUpdateSetting();
  }
  void skinUpdater?.checkNow();
};
$("usageEnabled").onclick = () => {
  const wanted=!usageReporter.enabled;
  s.usageUnsaved=usageReporter.setEnabled(wanted)!==wanted||!usageReporter.preferenceSaved;
  void cupReporter?.flush();
  renderUsageSetting();
};
$("chinaMirrorEnabled").onclick = () => { skinUpdater?.setChinaMirrorEnabled(!skinUpdater.chinaMirrorEnabled); renderSkinUpdateSetting(); };
for (const id of ["activeBrightness","sleepBrightness","rotationMinutes"]) $(id).oninput = () => {
  s.displayDraft = {...(s.displayDraft ?? s.displaySettings?.preferences ?? DEFAULT_DISPLAY_PREFERENCES),[id]:Number($(id).value)};
  s.displayDirty = true;
  renderDisplaySettings();
};
$("retryDisplay").onclick = () => displayManager?.refresh();
$("saveDisplay").onclick = async () => {
  const manager = displayManager;
  try {
    const result = await manager?.save(s.displayDraft);
    if (manager !== displayManager) return;
    if (result?.saved) { s.displayDirty = false; s.displayDraft = clone(s.displaySettings.preferences); }
  } catch (error) {
    if (manager !== displayManager) return;
    s.displaySettings.error = error.displayCode || "displaySaveFailed";
  }
  renderDisplaySettings();
};
$("galleryButton").onclick = openGallery;
$("nativeSettings").onclick = () => {
  location.href = `${s.baseUrl}/api/v1/plugins/settings.reaplugin/ui?backName=${enc(t("brand"))}`;
};
$("returnDashboard").onclick = returnToDashboard;
$("connectButton").onclick = async () => {
  const address = $("serverUrl").value.trim();
  $("connectButton").disabled = true;
  try {
    const ok = await connect(address);
    if (ok && s.workflow && s.connection.connected) closeDialog();
  } finally {
    $("connectButton").disabled = false;
  }
};
$("chartWrap").onpointermove = showChartCursor;
$("chartWrap").onpointerdown = showChartCursor;
$("chartWrap").onpointerleave = () => ($("chartTooltip").hidden = true);
document
  .querySelectorAll("[data-close]")
  .forEach((b) => (b.onclick = requestDialogClose));
document.querySelectorAll(".overlay").forEach((el) =>
  el.addEventListener("pointerdown", (e) => {
    if (e.target === el) requestDialogClose();
  }),
);
document.addEventListener("keydown", (e) => {
  if (e.target.closest?.(".gp-overlay, dialog.ceramic-message")) return;
  if (e.key === "Escape" && s.modal) {
    e.preventDefault();
    requestDialogClose();
    return;
  }
  if (s.modal === "keypadDialog") {
    if (/^\d$/.test(e.key) || e.key === ".") {
      e.preventDefault();
      keypadInput(e.key);
    } else if (e.key === "Backspace") {
      e.preventDefault();
      keypadInput("delete");
    } else if (e.key === "Enter" && !$("keypadDone").disabled) {
      e.preventDefault();
      $("keypadDone").click();
    }
  }
  if (e.key === "Tab" && s.modal) {
    const items = [
      ...$(s.modal).querySelectorAll(
        "button:not(:disabled),input:not(:disabled),textarea:not(:disabled)",
      ),
    ].filter((el) => el.offsetParent !== null);
    if (running()) items.push($("stopButton"));
    const index = items.indexOf(document.activeElement);
    if (e.shiftKey && index <= 0) {
      e.preventDefault();
      items.at(-1)?.focus();
    } else if (!e.shiftKey && index === items.length - 1) {
      e.preventDefault();
      items[0]?.focus();
    }
  }
});
new ResizeObserver(() => {
  renderChart();
  if (s.modal === "profileDialog") renderProfilePreview();
}).observe($("chartWrap"));
setTheme(s.theme);
localize();
usageReporter = createUsageReporter({currentVersion:SKIN_VERSION,getContext:() => ({
  pageUrl:location.href, apiUrl:s.baseUrl, host:window.__DECENT_HOST__,
  settings:s.settings, connection:s.connection, machineState:machineState(),
  busy:s.busy || Boolean(s.awaiting) || running(),
})});
usageReporter.start();
function cupEnvironmentMetadata(){
  let iana=null;try{iana=Intl.DateTimeFormat().resolvedOptions().timeZone??null}catch{}
  return {machineInfo:s.machineInfo,info:s.info,host:window.__DECENT_HOST__,onecupVersion:SKIN_VERSION,timezone:{iana,utc_offset_minutes:-new Date().getTimezoneOffset()}};
}
cupReporter=createCupReporter({isEnabled:()=>usageReporter.enabled,getClient:()=>client,getInstallationId:()=>usageReporter.getInstallationId(),getContext:()=>({
  pageUrl:location.href,apiUrl:s.baseUrl,host:window.__DECENT_HOST__,settings:s.settings,connection:s.connection,machineState:machineState(),busy:s.busy||Boolean(s.awaiting)||running()
}),getMetadata:cupEnvironmentMetadata,onError:(_error,detail)=>{if((detail.persisted===false||detail.permanent===true)&&Date.now()-cupPersistenceWarningAt>60000){cupPersistenceWarningAt=Date.now();toast(detail.permanent?(s.language==='zh'?'本杯统计尚未送达，数据已保留待处理':'Cup upload needs attention; the saved data is retained.'):(s.language==='zh'?'本杯待上报数据未确认保存，请保留此页':'Pending cup data could not be verified. Keep this page open.'),true);}}});
cupReporter.start();
connect(s.baseUrl);
startWorkflowPolling();
window.addEventListener("pagehide", () => {
  persistRunDraft(true);
  displayManager?.stop();
  workflowPollClosed = true;
  clearInterval(workflowPollTimer);
  s.grinderSubscription?.();
  window.thisCupGrinderPanel?.detachClient?.(true);
  s.grinderObserverStop?.();
  client?.close();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    client?.refreshRefillSetting(true);
    client?.grinder.refreshObservation?.().catch(() => {});
    displayManager?.refresh();
  }
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) {
    s.busy = false; s.awaiting = null;
    startWorkflowPolling();
    connect(s.baseUrl);
  }
});
// Device panels use these small hooks without gaining access to a second connection.
window.thisCup = {
  get client() {
    return client;
  },
  get state() {
    return s;
  },
  getWorkflow: () => clone(s.workflow),
  getProfileIdentity: () => s.workflowConflict ? null : s.profileIdentity,
  refreshProfileLibrary,
  isRunning: () => running() || Boolean(s.skinUpdating),
  stop: () => sendCommand("stop"),
  translate: t,
  notice: toast,
  openDialog,
  closeDialog,
  refreshContext: async () => {
    const c = await client.loadContext();
    s.devices = c.devices ?? [];
    s.profiles = c.profiles ?? [];
    setWorkflow(c.workflow);
    render();
  },
  onSnapshot,
  renderIntroShot: (svg, shot) => {
    const points = pointsOf(shot);
    if (!svg || points.length < 2) return false;
    plot(svg, points, {stageLabels:false});
    return true;
  },
  render,
};

// Peripheral controls do not gate the main coffee workflow unless Decaid itself requires a scale.
Object.assign(strings.zh, {
  apiWriteDuringRun: "发送设置期间机器状态已变化。设置可能已受理，请停止后核对，草稿已保留。",
  preferencesNotSaved: "偏好未保存，浏览器存储不可用",
  scaleConnectingBackground: "已关闭秤面板，可重新打开查看连接状态",
  readbackUnconfirmed: "操作未确认 · 草稿已保留",
  apiWorkflowSuperseded: "本次操作已被后续操作替代，结果未确认。草稿已保留，请重新读取后再调整。",
  apiWorkflowConflict: "设备拒绝了本次配方请求，冲突原因未确认。草稿已保留，请重新读取后再调整。",
  draftBeforeProfileChange: "请先应用或还原本杯调整，再切换方案。",
  draftBeforeAddressChange: "草稿已保留。请先应用或还原，再连接其他地址。",
  invalidAddress: "请输入有效的 Decaid HTTP 或 HTTPS 地址。",
  favoriteReadbackMismatch: "收藏读回与请求不同，本次更新未确认。",
  scalePowerWriteUnknown: "保存响应中断，结果未确认。本页已暂停修改此设置；其他功能可正常使用。",
  scalePowerUnconfirmed: "设置结果未确认，请重新打开此页读取实际设置。",
  scalePowerReadbackMismatch: "秤休眠设置读回与请求不同，本次设置未生效或已被更改。",
  apiInvalidResponse: "设备返回了无法读取的数据",
  apiRequestFailed: "设备请求失败",
  apiNetworkError: "设备连接失败，请检查连接；已发送的操作请先核实结果。",
  apiNoScale: "未连接秤；Decaid 当前设置要求先连接秤",
  apiTareDuringShot: "萃取中不可清零",
  apiReadTimeout: "读取设备超时，请检查连接",
  apiWriteTimeout: "设备响应超时，操作结果待核实；请勿重复点击",
  apiMachineRunning: "机器正在运行，停止后才能更改",
  apiUnknownState: "尚未确认机器状态，请重新读取后再操作",
  apiWriteBusy: "上一项操作仍在处理",
  apiInvalidProfile: "该方案缺少可执行步骤",
  apiUnknownAction: "未知操作",
  apiPhysicalStart: "这台机器需按冲煮头实体按键启动",
  apiUnknownCapability: "尚未确认机器的启动能力",
  apiStateUnconfirmed: "已发送请求，但机器尚未进入目标状态；请检查冲煮头按键和设备状态",
  sameExecutionExists: "Decaid 已有相同曲线参数的方案，不能只改名称另存。",
  saveReadbackMismatch: "保存后的名称或参数与本次提交不一致，保存结果尚未确认。",
  workflowConflict: "其他页面已修改配方",
  workflowConflictNotice:
    "其他页面已修改配方，草稿已保留。请先重新读取，再调整。",
  reloadRecipe: "重新读取",
  workflowReloaded: "已重新读取当前配方",
  stopped: "已停止",
  state_cleaning: "正在清洁",
  state_descaling: "正在除垢",
  state_fwupgrade: "固件更新中",
  state_busy: "机器处理中",
  state_error: "机器需要检查",
  state_booting: "机器启动中",
  state_calibration: "正在校准",
  state_selftest: "机器自检中",
  state_airpurge: "正在排空",
  gallery: "待机图库",
  allIllustrations: "经典插画",
  slideshow: "自动轮播",
  useImage: "使用这张",
  imageSaved: "待机图片已设置",
  manualGrindSaved: "研磨备注已加入草稿",
  physicalStart: "按冲煮头按键开始",
  physicalFlush: "请按冲煮头上的冲洗键开始冲洗",
  physicalSteam: "请按冲煮头上的蒸汽键开始出蒸汽",
  physicalHotWater: "请按冲煮头上的热水键开始出热水",
  flushSettings: "冲洗设置",
  steamSettings: "蒸汽设置",
  hotwaterSettings: "热水设置",
  moreHistory: "加载更早记录",
  scalePower: "机器休眠时",
  displayOff: "休眠并保持连接",
  disconnectMode: "关机并断开",
  disabledMode: "保持开启",
  scalePowerHint: "休眠：唤醒机器时恢复称重。关机：需手动开秤后重连。手动断开也可能关闭秤电源，具体行为取决于秤的支持情况。",
  timerStart: "计时开始",
  timerStop: "计时暂停",
  timerReset: "计时归零",
  timerCommandSent: "计时指令已发送",
  timerReading: "秤计时",
  scaleDataInterrupted: "秤已连接，称重数据中断",
  deviceStatusSyncing: "正在同步 Decaid 设备状态",
  scaleStale: "秤读数已过期",
  needsWater: "给水箱加点水",
  waterHint: "补水后，机器会自行恢复。",
  ambientBack: "查看状态",
  ambientWake: "唤醒咖啡机",
  scaleBlocked: "Decaid 设置要求连接秤后才能萃取",
  scaleOptional: "未连接秤，无法按重量停杯",
  grinderNotes: "研磨备注",
  grinderModel: "磨豆机",
  grinderSetting: "研磨刻度",
  connectMachine: "连接咖啡机",
  available: "可连接",
  unavailable: "未发现",
  connectingDevice: "连接中",
  deviceDisconnected: "已断开",
});
Object.assign(strings.en, {
  apiWriteDuringRun: "Machine state changed while saving. The request may already be accepted. Check settings after stopping; your draft is retained.",
  preferencesNotSaved: "Preferences could not be saved. Browser storage is unavailable.",
  scaleConnectingBackground: "Reopen the scale panel to check the connection.",
  readbackUnconfirmed: "Update unconfirmed · draft retained",
  apiWorkflowSuperseded: "This operation was superseded by a later operation. The result is unconfirmed. Your draft is retained; reload before adjusting again.",
  apiWorkflowConflict: "The device rejected this recipe request. The cause of the conflict is unconfirmed. Your draft is retained; reload before adjusting again.",
  draftBeforeProfileChange: "Apply or reset your cup changes before switching profiles.",
  draftBeforeAddressChange: "Your draft is retained. Apply or reset it before connecting to another address.",
  invalidAddress: "Enter a valid Decaid HTTP or HTTPS address.",
  favoriteReadbackMismatch: "Favorite readback differs from the request. This update is unconfirmed.",
  scalePowerWriteUnknown: "The save response was interrupted. Further changes to this setting are paused on this page; other features remain available.",
  scalePowerUnconfirmed: "Setting not confirmed. Reopen this page to check the saved value.",
  scalePowerReadbackMismatch: "Scale sleep readback differs from the request. The setting was not applied or was changed elsewhere.",
  apiInvalidResponse: "The device returned unreadable data",
  apiRequestFailed: "Device request failed",
  apiNetworkError: "The device connection failed. Check the connection and verify any request already sent.",
  apiNoScale: "No scale is connected. Decaid requires a scale before brewing.",
  apiTareDuringShot: "The scale cannot be tared during a shot",
  apiReadTimeout: "Reading the device timed out. Check the connection.",
  apiWriteTimeout: "The device response timed out. Verify the result before trying again.",
  apiMachineRunning: "The machine is running. Stop it before making changes.",
  apiUnknownState: "The machine state is unconfirmed. Reload before continuing.",
  apiWriteBusy: "The previous operation is still in progress",
  apiInvalidProfile: "This profile has no executable stages",
  apiUnknownAction: "Unknown action",
  apiPhysicalStart: "Use the physical group-head button to start this machine",
  apiUnknownCapability: "The machine's start capability has not been confirmed",
  apiStateUnconfirmed: "Request sent, but the machine has not reached the requested state. Check the group-head button and machine status.",
  sameExecutionExists: "Decaid already has a profile with these curve settings. A different name alone cannot create another copy.",
  saveReadbackMismatch: "The saved name or settings differ from what you submitted. The save could not be confirmed.",
  workflowConflict: "Recipe changed elsewhere",
  workflowConflictNotice:
    "Another page changed the recipe. Your draft is retained. Reload before making further changes.",
  reloadRecipe: "Reload recipe",
  workflowReloaded: "Current recipe reloaded",
  stopped: "Stopped",
  state_cleaning: "Cleaning",
  state_descaling: "Descaling",
  state_fwupgrade: "Updating firmware",
  state_busy: "Machine busy",
  state_error: "Check the machine",
  state_booting: "Machine starting",
  state_calibration: "Calibrating",
  state_selftest: "Self-test",
  state_airpurge: "Purging",
  gallery: "Sleep gallery",
  allIllustrations: "Classic illustrations",
  slideshow: "Slideshow",
  useImage: "Use this image",
  imageSaved: "Sleep image saved",
  manualGrindSaved: "Grind notes added to draft",
  physicalStart: "Start with the group-head button",
  physicalFlush: "Press the flush button on the group head to start rinsing",
  physicalSteam: "Press the steam button on the group head to start steaming",
  physicalHotWater: "Press the hot-water button on the group head to dispense water",
  flushSettings: "Flush settings",
  steamSettings: "Steam settings",
  hotwaterSettings: "Hot water settings",
  moreHistory: "Load earlier shots",
  scalePower: "When the machine sleeps",
  displayOff: "Sleep and stay connected",
  disconnectMode: "Power off and disconnect",
  disabledMode: "Keep scale on",
  scalePowerHint: "Sleep resumes weighing when the machine wakes. Power off requires turning the scale on manually before reconnecting. Disconnecting manually may also power the scale off. Support varies by scale.",
  timerStart: "Start timer",
  timerStop: "Pause timer",
  timerReset: "Reset timer",
  timerCommandSent: "Timer command sent",
  timerReading: "Scale timer",
  scaleDataInterrupted: "Scale connected; weighing data interrupted",
  deviceStatusSyncing: "Syncing Decaid device status",
  scaleStale: "Scale readings are stale",
  needsWater: "Time to refill the tank",
  waterHint: "The machine will resume when water is available.",
  ambientBack: "View status",
  ambientWake: "Wake the machine",
  scaleBlocked: "Decaid requires a connected scale before brewing",
  scaleOptional: "No scale · weight stop unavailable",
  grinderNotes: "Grind notes",
  grinderModel: "Grinder",
  grinderSetting: "Grind setting",
  connectMachine: "Connect machine",
  available: "Available",
  unavailable: "Not found",
  connectingDevice: "Connecting",
  deviceDisconnected: "Disconnected",
});
function setupExtraPanels() {
  const scale = document.createElement("div");
  scale.className = "overlay";
  scale.id = "scaleDialog";
  scale.hidden = true;
  scale.setAttribute("role", "dialog");
  scale.setAttribute("aria-modal", "true");
  scale.innerHTML = `<section class="dialog scale-dialog"><header class="dialog-header"><h2 id="scaleDialogTitle">${t("scaleDialog")}</h2><button id="scanScales" class="text-button">${t("scan")}</button><onecup-water></onecup-water><button id="closeScale" class="close-button" aria-label="${t("back")}">×</button></header><div class="dialog-content"><p id="scaleNativeStatus" role="status"></p><p id="scalePanelMessage" class="error-text" role="status"></p><div id="scaleList" class="scale-list"></div><div class="scale-controls"><strong id="scalePanelWeight">— g</strong><span id="scalePanelTimer" hidden></span><button id="scalePanelTare" class="button secondary">${t("tare")}</button></div><div id="scaleTimerControls" class="scale-controls"><button data-timer="start" class="button secondary">${t("timerStart")}</button><button data-timer="stop" class="button secondary">${t("timerStop")}</button><button data-timer="reset" class="button secondary">${t("timerReset")}</button></div><div class="scale-mode"><label for="scalePowerMode">${t("scalePower")}</label><select id="scalePowerMode"><option value="displayOff">${t("displayOff")}</option><option value="disconnect">${t("disconnectMode")}</option><option value="disabled">${t("disabledMode")}</option></select></div><p id="scalePowerHint" class="scale-power-hint"></p></div><footer class="dialog-footer"><button id="scaleBack" class="button secondary">${t("back")}</button></footer></section>`;
  document.body.append(scale);
  $("closeScale").onclick = $("scaleBack").onclick = closeDialog;
  $("scanScales").onclick = scanScales;
  $("scaleList").onclick = (e) => {
    const b = e.target.closest("[data-scale-connect]");
    if (b) connectScale(b.dataset.scaleConnect, b.dataset.connected === "true");
  };
  $("scalePanelTare").onclick = () => $("tareButton").click();
  scale
    .querySelectorAll("[data-timer]")
    .forEach((b) => (b.onclick = () => scaleTimer(b.dataset.timer)));
  $("scalePowerMode").onchange = saveScalePower;
  scale.onpointerdown = (e) => {
    if (e.target === scale) closeDialog();
  };
  $("scaleButton").onclick = openScales;
  const ambient = document.createElement("section");
  ambient.id = "ambientScreen";
  ambient.className = "ambient-screen";
  ambient.hidden = true;
  ambient.innerHTML =
    '<img id="ambientImage" alt=""><div class="ambient-shade"></div><div class="ambient-top"><span id="ambientClock" class="ambient-clock"></span><div class="water-header-actions"><onecup-water></onecup-water><button id="ambientBack"></button></div></div><div class="ambient-content"><h2 id="ambientTitle"></h2><p id="ambientMessage"></p></div>';
  document.body.append(ambient);
  $("ambientBack").onclick = () => {
    s.ambientDismissed = machineState();
    renderDevicesAndAmbient();
  };
  const wakeFromImage = () => {
    if (machineState() === "sleeping" && connected() && !s.awaiting)
      sendCommand("wake");
  };
  ambient.addEventListener("click", wakeFromImage);
  ambient.addEventListener("keydown", (e) => {
    if (machineState() !== "sleeping") return;
    e.stopPropagation();
    if (["Enter", " ", "Tab"].includes(e.key)) e.preventDefault();
    if (!e.repeat && ["Enter", " "].includes(e.key)) wakeFromImage();
  });
  async function loadAmbientAssets(attempt=0) {
    try {
      const response=await fetch('./assets/ambient.json',{cache:'no-store'});
      if(!response.ok) throw new Error('manifest');
      const data=await response.json();
      if(!Array.isArray(data.sleep) || !data.sleep.length) throw new Error('manifest');
      s.ambientAssets=data; renderDevicesAndAmbient();
    } catch {
      if(attempt<12) setTimeout(()=>loadAmbientAssets(attempt+1),Math.min(30000,2000*(attempt+1)));
    }
  }
  loadAmbientAssets();
  document.addEventListener(
    "pointerdown",
    () => {
      if (
        connected() &&
        machineState() !== "sleeping" &&
        Date.now() - (s.lastHeartbeat ?? 0) > 15000
      ) {
        s.lastHeartbeat = Date.now();
        client.post("/machine/heartbeat").catch(() => {});
      }
    },
    { passive: true },
  );
}
function renderDevicesAndAmbient() {
  const scaleButton = $("scaleButton");
  if (!scaleButton) return;
  scaleButton.classList.toggle(
    "connected",
    s.connection.scaleConnected && !s.connection.scaleStale && s.connection.deviceStreamConnected !== false,
  );
  const scaleReadLabel = t(s.connection.scaleConnected && s.connection.scaleStreamConnected === false ? "scaleDataInterrupted" : "scaleStale");
  scaleButton.title = s.connection.deviceStreamConnected === false ? t("deviceStatusSyncing") : s.connection.scaleStale
    ? scaleReadLabel
    : t(s.connection.scaleConnected ? "scaleReady" : "scaleOffline");
  if (s.connection.scaleStale) {
    $("weightTitle").textContent = scaleReadLabel;
    $("weightNote").textContent = scaleReadLabel;
  } else $("weightTitle").textContent = s.mode === "running" ? (s.language === "zh" ? "当前出液" : "Cup weight") : t("liveWeight");
  if (!s.connection.scaleConnected && machineState() === "idle" && !s.awaiting && s.mode !== "finished") {
    const blocked = !!s.settings?.blockOnNoScale;
    const physical = !blocked && !canStartFromScreen();
    const detail = $("stateDetail");
    const message = blocked ? t("scaleBlocked") : t("scaleOptional");
    setGroupHeadHint(detail, physical ? t("physicalStart") + "\n" + message : message, physical ? "brew" : null);
  }
  if ($("scalePanelWeight")) {
    $("scalePanelWeight").textContent = s.connection.scaleStale ? scaleReadLabel : `${fmt(s.snapshot.scale?.weight)} g`;
    $("tareButton").disabled = $("scalePanelTare").disabled =
      !s.connection.connected || !s.connection.scaleConnected || s.connection.scaleStale ||
      s.connection.scaleStreamConnected === false || running() || s.busy || !!s.scaleTareBusy;
    document
      .querySelectorAll("[data-timer]")
      .forEach(
        (b) =>
          (b.disabled =
            !s.connection.scaleConnected || s.connection.scaleStale || running() || !!s.scaleTimerBusy),
      );
    renderScaleTimer();
  }
  if (Array.isArray(s.snapshot.devices)) {
    const changed = JSON.stringify(s.devices) !== JSON.stringify(s.snapshot.devices) ||
      $("scaleList").dataset.deviceStreamConnected !== String(client?.connection?.deviceStreamConnected);
    s.devices = s.snapshot.devices;
    if (changed && s.modal === "scaleDialog") renderScaleList();
  }
  renderScaleNativeStatus();
  const ambient = $("ambientScreen");
  if (!ambient) return;
  const state = machineState(),
    isSleep = state === "sleeping",
    isWater = state === "needswater";
  const grinder = client?.grinder.cachedState;
  const uncertainGrinder = ["checking", "unknown"].includes(grinder?.observation);
  const ambientState = isSleep || isWater;
  const command = grinder?.operation?.kind ?? grinder?.operation;
  const motionPhase = ["adjusting", "starting", "stopping"].includes(grinder?.phase);
  // The plugin is also busy while reading registers or writing an RPM setting.
  // Older drivers may only report busy, so keep offering Stop for unknown work.
  const mayMove = motionPhase || grinder?.grind || grinder?.state === "grinding" ||
    ((grinder?.busy || command) && !["readAll", "reading", "motor"].includes(command));
  // The driver reports state=unknown while adjusting a moving burr. A fresh
  // phase from the driver is usable; an invalidated or disconnected sample is not.
  const confirmedMotion = grinder?.connected && mayMove && (!uncertainGrinder ||
    (grinder.observation === "unknown" && !grinder.observationReason && motionPhase));
  if (mayMove) {
    s.grinderOperationPending = true;
    s.grinderIdleDeviceId = null;
  } else if (!uncertainGrinder && grinder?.connected && grinder.state === "idle" && !grinder.busy && !command) {
    s.grinderOperationPending = false;
    s.grinderIdleDeviceId = grinder.deviceId ?? null;
  }
  if (!mayMove && !uncertainGrinder && (!s.grinderOperationPending || (grinder?.connected && grinder.state === "idle"))) {
    s.grinderProtectionShown = false;
    window.thisCupGrinderPanel?.closeProtection();
  }
  if (ambientState && confirmedMotion && !s.grinderProtectionShown && !s.grinderProtectionOpening && window.thisCupGrinderPanel) {
    s.grinderProtectionOpening = true;
    try {
      window.thisCupGrinderPanel.openProtection();
      s.grinderProtectionShown = Boolean($("grinderHost")?.childElementCount);
    } finally { s.grinderProtectionOpening = false; }
  }
  $("grinderHost")?.classList.toggle("protect-motion", Boolean(s.grinderProtectionShown));
  // A checking notification cannot end an operation. Keep the mounted panel
  // in front until confirmed idle, or restore the ambient screen on manual Back.
  if (ambientState && s.grinderProtectionShown && $("grinderHost")?.childElementCount) {
    ambient.hidden = true;
    return;
  }
  if (!isSleep && !isWater) {
    s.ambientDismissed = null;
    ambient.hidden = true;
    return;
  }
  if (s.ambientDismissed === state) {
    ambient.hidden = true;
    return;
  }
  const enteringSleep =
    isSleep && (ambient.hidden || !ambient.classList.contains("sleep"));
  ambient.hidden = false;
  ambient.className = `ambient-screen ${isSleep ? "sleep" : "water"}`;
  ambient.querySelector(".ambient-shade").hidden = isSleep;
  ambient.querySelector(".ambient-top").hidden = isSleep;
  ambient.querySelector(".ambient-content").hidden = isSleep;
  if (isSleep) {
    ambient.setAttribute("role", "button");
    ambient.setAttribute("aria-label", t("ambientWake"));
    ambient.setAttribute(
      "aria-disabled",
      String(!connected() || !!s.awaiting || s.busy),
    );
    ambient.tabIndex = 0;
  } else {
    ambient.removeAttribute("role");
    ambient.removeAttribute("aria-label");
    ambient.removeAttribute("aria-disabled");
    ambient.removeAttribute("tabindex");
  }
  $("ambientClock").textContent = isSleep
    ? ""
    : new Date().toLocaleTimeString(
        s.language === "zh" ? "zh-CN" : "en-GB",
        { hour: "2-digit", minute: "2-digit" },
      );
  $("ambientBack").textContent = isSleep ? "" : t("ambientBack");
  $("ambientTitle").textContent = isSleep ? "" : t("needsWater");
  $("ambientMessage").textContent = isSleep
    ? ""
    : !connected()
      ? t("connectionLost")
      : t("waterHint");
  const assets = s.ambientAssets;
  const rawSleep = assets?.sleep ?? assets?.sleepImages ?? [];
  let images = Array.isArray(rawSleep) ? rawSleep : [];
  try {
    const chosen = JSON.parse(store.get("sleepImages", "null"));
    if (Array.isArray(chosen) && chosen.length) {
      const filtered = images.filter((path) => chosen.includes(path));
      if (filtered.length) images = filtered;
    }
  } catch {}
  const savedImage = store.get("sleepImage", "");
  const raw = isSleep
    ? savedImage && images.includes(savedImage)
      ? savedImage
      : images[(s.ambientIndex ?? 0) % Math.max(1, images.length)]
    : (assets?.waterNeeded ?? assets?.water ?? assets?.needsWater);
  const image = typeof raw === "string" ? raw : (raw?.src ?? raw?.path);
  if (image) {
    const path =
      image.startsWith("assets/") ||
      image.startsWith("./") ||
      image.startsWith("/")
        ? image
        : `assets/${image}`;
    if ($("ambientImage").getAttribute("src") !== path)
      $("ambientImage").src = path;
    $("ambientImage").hidden = false;
  } else { $("ambientImage").src = "assets/sleep/1280x800/Cozy-Home.jpg"; $("ambientImage").hidden = false; }
  if (enteringSleep) {
    scheduleAmbientRotation();
    ambient.focus({ preventScroll: true });
  }
}
function scheduleAmbientRotation() {
  clearTimeout(s.ambientTimer);
  s.ambientTimer = setTimeout(() => {
    if (machineState() !== "sleeping" || $("ambientScreen").hidden) return;
    s.ambientIndex = (s.ambientIndex ?? 0) + 1;
    renderDevicesAndAmbient();
    scheduleAmbientRotation();
  }, (s.displaySettings?.preferences?.rotationMinutes ?? 20) * 60 * 1000);
}
function scaleIsConnecting(owner = client) {
  return owner?.snapshot?.deviceConnectionStatus?.phase === "connectingScale" ||
    (owner?.snapshot?.devices ?? []).some(d => d.type === "scale" && d.state === "connecting");
}
function setScalePanelMessage(text, connectionError = null) {
  const message = $("scalePanelMessage");
  message.textContent = text;
  if (connectionError) message.scaleConnectionError = {...connectionError, text};
  else delete message.scaleConnectionError;
  message.scaleMessageRevision = (message.scaleMessageRevision ?? 0) + 1;
  return message.scaleMessageRevision;
}
function renderScaleNativeStatus() {
  const node = $("scaleNativeStatus");
  if (!node) return;
  const status = client?.snapshot?.deviceConnectionStatus, scales = (client?.snapshot?.devices ?? s.devices ?? []).filter(d => d.type === "scale");
  const primary = scales.find(d => d.state === "connected" && d.connectionRole !== "auxiliary");
  const auxiliary = scales.filter(d => d.state === "connected" && d.connectionRole === "auxiliary");
  const text = (zh, en) => s.language === "zh" ? zh : en;
  const syncing = client?.connection?.deviceStreamConnected === false;
  const parts = [syncing ? text("正在同步 Decaid 设备状态", "Syncing Decaid device status") : primary ? text("主秤 · ", "Primary scale · ") + primary.name : text("Decaid 未连接主秤", "Decaid has no primary scale connected")];
  if (!syncing && auxiliary.length) parts.push(text("辅助秤 · ", "Auxiliary scale · ") + auxiliary.map(d => d.name).join(", "));
  if (!syncing && scaleIsConnecting()) parts.push(text("Decaid 正在连接蓝牙秤", "Decaid is connecting a scale") + (scales.some(d => d.state === "connecting") ? " · " + scales.filter(d => d.state === "connecting").map(d => d.name).join(", ") : ""));
  else if (!syncing && status?.pendingAmbiguity === "scalePicker") parts.push(text("请选择要使用的蓝牙秤 · ", "Choose the scale to use · ") + (status.foundScales ?? []).map(d => d.name).join(", "));
  else if (!syncing && status?.error?.kind === "scaleConnectFailed" && status.error.deviceId !== primary?.id)
    parts.push(text("Decaid 连接失败 · ", "Decaid connection failed · ") + (status.error.deviceName ?? "") + ": " + (status.error.message ?? ""));
  node.textContent = parts.join(" · ");
  const message = $("scalePanelMessage"), notice = message?.scaleConnectionError;
  const recovered = notice?.disconnect
    ? scales.some(d => d.id === notice.id && d.state === "disconnected")
    : notice?.id === primary?.id;
  if (!syncing && notice && recovered && notice.source === client?.baseUrl && message.textContent === notice.text) {
    setScalePanelMessage("");
  }
  document.querySelectorAll("#scaleList [data-scale-connect]").forEach(button => {
    button.disabled = running() || Boolean(s.scaleBusy) || syncing || scaleIsConnecting() || button.dataset.scaleRole === "auxiliary";
  });
}
async function openScales() {
  const sequence = s.scalePanelSequence = (s.scalePanelSequence ?? 0) + 1;
  const scaleClient = client;
  const settingsRevision = s.scaleSettingsRevision ?? 0;
  const active = () => s.modal === "scaleDialog" && s.scalePanelSequence === sequence && client === scaleClient;
  openDialog("scaleDialog");
  const message = $("scalePanelMessage");
  const notice = message.scaleConnectionError;
  if (notice && notice.source !== scaleClient.baseUrl)
    setScalePanelMessage(message.textContent === notice.text ? "" : message.textContent);
  renderScalePanel();
  try {
    const [, settings] = await Promise.all([
      scaleClient.refreshDevices(),
      scaleClient.get("/settings"),
    ]);
    if (!active()) return;
    const devices = scaleClient.snapshot.devices;
    s.devices = devices;
    if ((s.scaleSettingsRevision ?? 0) === settingsRevision) s.settings = settings;
    renderScalePanel();
  } catch (error) {
    if (!active() || (s.scaleSettingsRevision ?? 0) !== settingsRevision) return;
    setScalePanelMessage(explainError(error));
  }
}
function renderScalePanel() {
  $("scaleDialogTitle").textContent = t("scaleDialog");
  $("scanScales").textContent = t("scan");
  $("scanScales").disabled = !!s.scaleBusy || running();
  $("scaleBack").textContent = t("back");
  $("closeScale").setAttribute("aria-label", t("back"));
  $("scalePanelTare").textContent = t("tare");
  $("scalePowerMode").previousElementSibling.textContent = t("scalePower");
  $("scalePowerHint").textContent = t(scalePowerRequests.get(s.baseUrl)?.uncertain ? "scalePowerWriteUnknown" : "scalePowerHint");
  [...$("scalePowerMode").options].forEach(
    (option) =>
      (option.textContent = t(
        {
          displayOff: "displayOff",
          disconnect: "disconnectMode",
          disabled: "disabledMode",
        }[option.value],
      )),
  );
  $("scalePowerMode").value = s.settings?.scalePowerMode ?? "disabled";
  $("scalePowerMode").disabled = scalePowerRequests.has(s.baseUrl);
  document
    .querySelectorAll("[data-timer]")
    .forEach(
      (b) =>
        (b.textContent = t(
          { start: "timerStart", stop: "timerStop", reset: "timerReset" }[
            b.dataset.timer
          ],
        )),
    );
  renderScaleList();
  renderDevicesAndAmbient();
}
function renderScaleList() {
  const list = $("scaleList");
  list.dataset.deviceStreamConnected = String(client?.connection?.deviceStreamConnected);
  const focused = list.contains(document.activeElement);
  const focusedId = document.activeElement?.dataset?.scaleConnect;
  const scales = s.devices.filter((d) => d.type === "scale");
  $("scaleList").innerHTML = scales.length
    ? scales
        .map(
          (d) =>
            `<div class="scale-item"><div><strong>${escapeHTML(d.name)}</strong><small>${client?.connection?.deviceStreamConnected === false ? t("deviceStatusSyncing") : d.connectionRole === "auxiliary" ? (s.language === "zh" ? "辅助秤 · 在 Decaid 中管理" : "Auxiliary scale · manage in Decaid") : d.state === "connected" ? (s.language === "zh" ? "主秤 · " : "Primary scale · ") + t("scaleReady") : t(d.state === "connecting" ? "connectingDevice" : d.available ? "available" : "deviceDisconnected")}</small></div><button class="button secondary" data-scale-connect="${escapeHTML(d.id)}" data-connected="${d.state === "connected"}" data-scale-role="${escapeHTML(d.connectionRole ?? "primary")}" ${running() || s.scaleBusy || client?.connection?.deviceStreamConnected === false || scaleIsConnecting() || d.connectionRole === "auxiliary" ? "disabled" : ""}>${t(d.state === "connected" ? "disconnect" : "connect")}</button></div>`,
        )
        .join("")
    : `<div class="empty-message">${t("noScale")}</div>`;
  if (focused) {
    const next = [...list.querySelectorAll('[data-scale-connect]')]
      .find(button => button.dataset.scaleConnect === focusedId && !button.disabled);
    (next || $("closeScale")).focus({preventScroll:true});
  }
}
async function scanScales() {
  if (s.scaleBusy || running()) return;
  const owner = client;
  s.scaleBusy = true;
  $("scanScales").disabled = true;
  const messageRevision = setScalePanelMessage(t("loading"));
  // Reopening keeps this operation; a newer notice takes ownership from it.
  const ownsMessage = () => owner === client && $("scalePanelMessage").scaleMessageRevision === messageRevision;
  try {
    const devices = await owner.scanDevices();
    if (owner !== client) return;
    s.devices = devices;
    if (ownsMessage()) setScalePanelMessage(t("scanDone"));
  } catch (error) {
    if (ownsMessage()) setScalePanelMessage(explainError(error));
  } finally {
    if (owner === client) {
      s.scaleBusy = false;
      if (s.modal === "scaleDialog") renderScalePanel();
    }
  }
}
async function connectScale(id, disconnect) {
  if (s.scaleBusy || running()) return;
  const sequence = s.scalePanelSequence, owner = client;
  const active = () => s.modal === "scaleDialog" && s.scalePanelSequence === sequence && client === owner;
  if (!active()) return;
  const auxiliary = () => owner.snapshot.devices.some(d => d.id === id && d.connectionRole === "auxiliary");
  if (owner.connection.deviceStreamConnected === false || scaleIsConnecting(owner) || auxiliary()) { renderScaleNativeStatus(); return; }
  let revision = $("scalePanelMessage").scaleMessageRevision;
  const ownsMessage = () => owner === client && s.modal === "scaleDialog" &&
    $("scalePanelMessage").scaleMessageRevision === revision;
  s.scaleBusy = true;
  renderScalePanel();
  try {
    await owner.requireIdle();
    if (!active() || running() || owner.connection.deviceStreamConnected === false || scaleIsConnecting(owner) || auxiliary()) return;
    await owner.request("PUT", `/devices/${disconnect ? "disconnect" : "connect"}`, {deviceId:id}, 35000);
    if (active()) { const devices = await owner.refreshDevices(); if (active()) { s.devices = devices; renderScaleNativeStatus(); } }
  } catch (error) {
    if (owner !== client || s.modal !== "scaleDialog") return;
    if (error.status === 409) {
      if (ownsMessage()) revision = setScalePanelMessage(s.language === "zh" ? "Decaid 未接纳本次请求，请查看当前设备状态。" : "Decaid did not accept this request. Check the current device status.", {source:owner.baseUrl, id, disconnect});
      try { const devices = await owner.refreshDevices(); if (active()) { s.devices = devices; renderScaleNativeStatus(); } }
      catch (readError) { if (active() && ownsMessage()) setScalePanelMessage(explainError(readError)); }
    } else {
      if (ownsMessage()) setScalePanelMessage(explainError(error), {source:owner.baseUrl, id, disconnect});
    }
  } finally {
    if (owner === client) {
      s.scaleBusy = false;
      if (s.modal === "scaleDialog") renderScalePanel();
    }
  }
}
function renderScaleTimer() {
  const output = $("scalePanelTimer");
  if (!output) return;
  const milliseconds = num(s.snapshot.scale?.timerValue);
  const available =
    s.connection.scaleConnected &&
    !s.connection.scaleStale &&
    milliseconds !== null &&
    milliseconds >= 0;
  output.hidden = !available;
  if (!available) {
    output.textContent = "";
    return;
  }
  const seconds = Math.floor(milliseconds / 1000);
  output.textContent = `${t("timerReading")} ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
async function scaleTimer(action) {
  if (
    !s.connection.scaleConnected ||
    s.connection.scaleStale ||
    running() ||
    s.scaleTimerBusy ||
    !["start", "stop", "reset"].includes(action)
  )
    return;
  const owner = client;
  s.scaleTimerBusy = true;
  const revision = setScalePanelMessage(t("loading"));
  const ownsMessage = () => owner === client && $("scalePanelMessage").scaleMessageRevision === revision;
  renderDevicesAndAmbient();
  try {
    await owner.put(`/scale/timer/${action}`);
    if (ownsMessage()) setScalePanelMessage(t("timerCommandSent"));
  } catch (error) {
    if (ownsMessage()) setScalePanelMessage(explainError(error));
  } finally {
    if (owner === client) {
      s.scaleTimerBusy = false;
      renderDevicesAndAmbient();
    }
  }
}
const scalePowerRequests = new Map();
async function saveScalePower() {
  const sourceClient = client;
  const sourceUrl = s.baseUrl;
  if (scalePowerRequests.has(sourceUrl)) return;
  const request = { client: sourceClient, connection: s.connectSequence, panel: s.scalePanelSequence };
  const current = () => client === sourceClient && s.connectSequence === request.connection;
  const visible = () => current() && s.modal === "scaleDialog" && s.scalePanelSequence === request.panel;
  const value = $("scalePowerMode").value;
  s.scalePowerSave = request;
  scalePowerRequests.set(sourceUrl, request);
  s.scaleSettingsRevision = (s.scaleSettingsRevision ?? 0) + 1;
  $("scalePowerMode").disabled = true;
  try {
    await sourceClient.post("/settings", { scalePowerMode: value });
    request.acknowledged = true;
    if (!current()) return;
    const settings = await sourceClient.get("/settings");
    if (!current()) return;
    s.settings = settings;
    $("scalePowerMode").value = settings?.scalePowerMode ?? "disabled";
    if (settings?.scalePowerMode !== value)
      throw new Error(t("scalePowerReadbackMismatch"));
    if (visible()) toast(t("settingsSaved"));
  } catch (error) {
    // A transport failure does not mean the server abandoned the write.
    request.uncertain = !request.acknowledged && (!error.status || error.code === "apiInvalidResponse");
    if (request.uncertain && s.baseUrl === sourceUrl) {
      $("scalePowerHint").textContent = t("scalePowerWriteUnknown");
    }
    if (!current()) return;
    $("scalePowerMode").value = s.settings?.scalePowerMode ?? "disabled";
    if (s.modal === "scaleDialog") {
      setScalePanelMessage(t("scalePowerUnconfirmed"));
      toast(t("scalePowerUnconfirmed") + " " + explainError(error), true);
    }
  } finally {
    if (!request.uncertain && scalePowerRequests.get(sourceUrl) === request) scalePowerRequests.delete(sourceUrl);
    if (s.scalePowerSave === request) s.scalePowerSave = null;
    if (current()) {
      // Ignore settings reads begun before this save finished.
      s.scaleSettingsRevision = (s.scaleSettingsRevision ?? 0) + 1;
      $("scalePowerMode").disabled = scalePowerRequests.has(s.baseUrl);
    } else if (s.baseUrl === sourceUrl && s.modal === "scaleDialog") {
      // A reconnect to the same server must wait for its earlier write, then refresh.
      await openScales();
    }
  }
}

setupExtraPanels();
async function loadMoreHistory() {
  const sourceClient=client;
  try {
    const result = await sourceClient.history(s.history.length, 50);
    if(sourceClient!==client)return;
    const rows = Array.isArray(result) ? result : (result?.items ?? []);
    s.historyHasMore = rows.length === 50;
    const known = new Set(s.history.map((x) => x.id));
    s.history.push(...rows.filter((x) => !known.has(x.id)));
    renderHistoryList();
  } catch (error) {
    toast(explainError(error), true);
  }
}
function addSettingsExtras() {
  let node = $("settingsExtras");
  if (!node) {
    node = document.createElement("div");
    node.id = "settingsExtras";
    $("deviceDetails").before(node);
  }
  node.innerHTML = `<h3>${t("grinderNotes")}</h3><div class="setting-row"><label for="manualGrinder">${t("grinderModel")}</label><input id="manualGrinder" maxlength="120" value="${escapeHTML(s.draft?.context?.grinderModel ?? "")}" ${!editable() ? "disabled" : ""}></div><div class="setting-row"><label for="manualGrindSetting">${t("grinderSetting")}</label><input id="manualGrindSetting" maxlength="120" value="${escapeHTML(s.draft?.context?.grinderSetting ?? "")}" ${!editable() ? "disabled" : ""}></div><button id="stageGrindNotes" class="text-button" ${!editable() ? "disabled" : ""}>${s.language === "zh" ? "记入本杯草稿" : "Add to cup draft"}</button>`;
  $("stageGrindNotes").onclick = () => {
    if (!editable()) return;
    s.draft.context = {
      ...s.draft.context,
      grinderModel: $("manualGrinder").value.trim(),
      grinderSetting: $("manualGrindSetting").value.trim(),
    };
    render();
    $("applyAux").disabled = !editable() || !dirty() || !!s.workflowConflict;
    toast(t("manualGrindSaved"));
  };
}
function openGallery(preserve = false) {
  let dialog = $("galleryDialog");
  const sleeps = s.ambientAssets?.sleep ?? [];
  const classics = s.ambientAssets?.classic ?? [];
  if (preserve !== true || !s.gallerySelection) {
    let saved;
    try {
      saved = JSON.parse(store.get("sleepImages", "null"));
    } catch {}
    s.gallerySelection = new Set(
      Array.isArray(saved) && saved.length ? saved : sleeps,
    );
  }
  if (!dialog) {
    dialog = document.createElement("div");
    dialog.id = "galleryDialog";
    dialog.className = "overlay";
    dialog.hidden = true;
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.innerHTML =
      '<section class="dialog gallery-dialog"><header class="dialog-header"><h2 id="galleryTitle"></h2><button id="gallerySlideshow" class="button secondary"></button><button id="galleryClear" class="text-button"></button><onecup-water></onecup-water><button id="closeGallery" class="close-button">×</button></header><div id="galleryGrid" class="gallery-grid"></div><footer class="dialog-footer"><span id="galleryHint"></span><button id="galleryBack" class="button secondary"></button><button id="gallerySave" class="button primary"></button></footer></section>';
    document.body.append(dialog);
    $("closeGallery").onclick = $("galleryBack").onclick = openSettings;
    $("gallerySlideshow").onclick = () => {
      s.gallerySelection = new Set(s.ambientAssets?.sleep ?? []);
      openGallery(true);
    };
    $("galleryClear").onclick = () => {
      s.gallerySelection.clear();
      openGallery(true);
    };
    $("gallerySave").onclick = () => {
      if (!s.gallerySelection.size) return;
      store.set("sleepImages", JSON.stringify([...s.gallerySelection]));
      store.set("sleepImage", "");
      toast(t("imageSaved"));
      openSettings();
    };
    dialog.onpointerdown = (e) => {
      if (e.target === dialog) openSettings();
    };
  }
  $("galleryTitle").textContent = t("gallery");
  $("gallerySlideshow").textContent =
    s.language === "zh" ? "全选" : "Select all";
  $("galleryClear").textContent = t("clear");
  $("gallerySave").textContent = t("save");
  $("gallerySave").disabled = !s.gallerySelection.size;
  $("galleryBack").textContent = t("back");
  $("closeGallery").setAttribute("aria-label", t("back"));
  $("galleryHint").textContent =
    s.language === "zh"
      ? `已选 ${s.gallerySelection.size} / ${sleeps.length} 张 · 自动轮播`
      : `${s.gallerySelection.size} / ${sleeps.length} images · slideshow`;
  $("galleryGrid").innerHTML =
    sleeps
      .map(
        (path, i) =>
          `<button class="gallery-item ${s.gallerySelection.has(path) ? "selected" : ""}" aria-pressed="${s.gallerySelection.has(path)}" data-sleep-image="${escapeHTML(path)}"><img src="${escapeHTML(path)}" alt="${i + 1}" loading="lazy"><span>${i + 1}<b>${s.gallerySelection.has(path) ? "✓" : ""}</b></span></button>`,
      )
      .join("") +
    `<h3>${t("allIllustrations")}</h3>` +
    classics
      .map(
        (path) =>
          `<button class="gallery-item" data-classic-image="${escapeHTML(path)}"><img src="${escapeHTML(path)}" alt="${escapeHTML(path.split("/").at(-1))}" loading="lazy"><span>${escapeHTML(
            path
              .split("/")
              .at(-1)
              .replace(/\.[^.]+$/, ""),
          )} ↗</span></button>`,
      )
      .join("");
  $("galleryGrid").onclick = (e) => {
    const classic = e.target.closest("[data-classic-image]");
    if (classic) {
      $("galleryGrid").innerHTML =
        `<div class="gallery-full"><button id="galleryReturn" class="text-button">← ${t("back")}</button><img src="${escapeHTML(classic.dataset.classicImage)}" alt="${t("allIllustrations")}"></div>`;
      $("galleryReturn").onclick = () => openGallery(true);
      return;
    }
    const b = e.target.closest("[data-sleep-image]");
    if (b) {
      const path = b.dataset.sleepImage;
      if (s.gallerySelection.has(path)) s.gallerySelection.delete(path);
      else s.gallerySelection.add(path);
      b.classList.toggle("selected", s.gallerySelection.has(path));
      b.setAttribute("aria-pressed", String(s.gallerySelection.has(path)));
      b.querySelector("b").textContent = s.gallerySelection.has(path)
        ? "✓"
        : "";
      $("gallerySave").disabled = !s.gallerySelection.size;
      $("galleryHint").textContent =
        s.language === "zh"
          ? `已选 ${s.gallerySelection.size} / ${sleeps.length} 张 · 自动轮播`
          : `${s.gallerySelection.size} / ${sleeps.length} images · slideshow`;
    }
  };
  openDialog("galleryDialog");
}

window.ceramicUI=mountCeramic({state:s,get client(){return client},render,notice:toast,explainError,viewOf,shotYield,machineState,running,editable,canStart:canStartFromScreen,openDialog,closeDialog,openProfiles,command:sendCommand,withWrite,
onAssessmentSaved:(shot,feedback,sourceClient)=>cupReporter?.enqueue(shot,{type:'assessment_saved',feedback,client:sourceClient}).catch(()=>{}),
retryInventory:()=>s.mode==="finished"&&s.lastShot?.id===s.runId?syncFinishedInventory(s.lastShot):Promise.resolve(),
retryFinishedShot:()=>s.mode==="finished"&&s.runId?loadFinishedShot(s.runId,{retry:true}):Promise.resolve(),
setWorkflow:w=>setWorkflow(w,{force:true}),
updateAux:read=>{const draft=rebaseWorkflowDraft(s.workflow,s.draft,read);setWorkflow(read,{force:true});s.draft=draft;render()},
setProfileDraft:p=>{s.draft.profile=p;render()},
openCustomNumber:({value,key,onSave})=>{const back=s.modal;openKeypad(key);if(s.modal==='keypadDialog'){s.customNumber=onSave;s.keyText=String(value??'');s.keyReturn=back;renderKeypad();}}
});

let profileLibraryHistoryCache;
function profileLibraryHistory(){
 if(profileLibraryHistoryCache?.shots===s.history&&profileLibraryHistoryCache.count===s.history.length&&profileLibraryHistoryCache.entries===s.profiles)
  return profileLibraryHistoryCache.rows;
 const rows=s.history.map(shot=>({
  name:shot.workflow?.profile?.title??shot.workflow?.name,
  profileId:libraryHistoryIdentity(shot,s.profiles),
  hasProfileIdentity:Boolean(shot.workflow?.context?.extras?.thisCupProfileBinding?.id),
  dose:shot.workflow?.context?.targetDoseWeight,
  yield:shotYield(shot),
  timestamp:shot.timestamp,
 }));
 profileLibraryHistoryCache={shots:s.history,count:s.history.length,entries:s.profiles,rows};
 return rows;
}

window.profileLibrary = mountProfileLibrary({
 getEntries:()=>s.profiles, getFavorites:()=>s.favorites, getLanguage:()=>s.language,
 getHistory:profileLibraryHistory, getCurrentYield:()=>s.workflow?.context?.targetYield,
 onSelect:entry=>{s.selectedProfile=entry;s.selectedProfileUnavailable=false;s.profileSelectionRevision=(s.profileSelectionRevision??0)+1;},
 onFavorite:entry=>toggleFavorite(entry.id),
 canApply:()=>editable()&&!dirty()&&!hotWaterDirty()&&!s.workflowConflict,
 onApply:applyLibraryProfile,
 onCommunity:()=>window.onlineProfiles?.open('community'), onClose:()=>closeDialog()
});
window.profileIntro = mountProfileIntro(window.thisCup);
window.onlineProfiles = mountOnlineProfiles({getClient:()=>client,getLanguage:()=>s.language,getProfiles:()=>s.profiles,
 isAllowed:()=>s.modal==='profileDialog'&&!running()&&!s.busy,
 onLibrary:entries=>{s.profiles=entries;renderProfiles();},
 onBrowseLocal:entry=>{if(entry){window.profileLibrary?.open(entry);s.selectedProfile=entry;s.selectedProfileUnavailable=false;s.profileSelectionRevision=(s.profileSelectionRevision??0)+1;s.favoriteOnly=false;$("profileSearch").value='';}renderProfiles();scrollSelectedProfile(s.profileDialogSequence);},notice:toast,explainError});

function renderUpdateNotice(value){
  const ownNotice=Object.values(strings).some(lang=>s.error===lang.updateLegacyStatus||s.error===lang.updateConfirming);
  if(value.phase==='awaiting_confirmation'&&(!s.error||ownNotice))
    status(t(value.legacyConflict?'updateLegacyStatus':'updateConfirming'),true);
  else if(value.phase!=='awaiting_confirmation'&&ownNotice)status('');
}
// This module is created after the tasting UI so pending drafts can block reloads.
skinUpdater=createSkinUpdater({prepareInstall:preparePairedInstall,readReceipt:readPairedReceipt,currentVersion:SKIN_VERSION,getClient:()=>client,getContext:skinUpdateContext,onStatus:value=>{
  const blocked=value.blocked,changed=Boolean(s.skinUpdating)!==blocked;
  s.skinUpdating=blocked;renderSkinUpdateSetting();if(changed)render();
  renderUpdateNotice(value);
}});
skinUpdater.start();

// Scene changes and the readout can resize the chart after its first draw.
// A fresh projection prevents SVG aspect fitting from adding horizontal space.
if(typeof ResizeObserver==='function'){
 const chart=$('chart');
 const observer=new ResizeObserver(()=>{
  if(!chart.clientWidth||!chart.clientHeight)return;
  const box=chart.viewBox.baseVal;
  if(Math.abs(box.width-chart.clientWidth)>.5||Math.abs(box.height-chart.clientHeight)>.5){
   chartCache=null;renderChart();
  }
 });
 observer.observe(chart);
}
