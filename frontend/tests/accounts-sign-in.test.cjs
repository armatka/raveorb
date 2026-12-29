const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const test = require("node:test");
const ts = require("typescript");

function load(relative, dependencies = {}, extensionModule) {
  const filename = path.resolve(__dirname, "../src", relative);
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded.require = (name) => {
    if (Object.hasOwn(dependencies, name)) return dependencies[name];
    if (name === "react/jsx-runtime") {
      return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
    }
    return extensionModule ? extensionModule(name) : require(name);
  };
  loaded._compile(output, filename);
  return loaded.exports;
}

test("email OTP helpers normalize values, enforce six digits, and calculate cooldown", async () => {
  const otp = load("lib/emailOtp.ts");
  assert.equal(otp.normalizeEmail(" Person@Example.Test "), "person@example.test");
  assert.equal(otp.isValidEmail("person@example.test"), true);
  assert.equal(otp.isValidEmail("not-an-email"), false);
  assert.equal(otp.normalizeOtp("a12 34567"), "123456");
  assert.equal(otp.isValidOtp("123456"), true);
  assert.equal(otp.isValidOtp("12345"), false);
  assert.equal(otp.resendSecondsRemaining(1000, 1000), 60);
  assert.equal(otp.resendSecondsRemaining(1000, 31_000), 30);
  assert.equal(otp.resendSecondsRemaining(1000, 61_000), 0);

  const calls = [];
  const auth = {
    signInWithOtp: async (input) => { calls.push(["send", input]); return { error: null }; },
    verifyOtp: async (input) => { calls.push(["verify", input]); return { error: null }; },
  };
  await otp.sendEmailOtp(auth, "person@example.test");
  await otp.verifyEmailOtp(auth, "person@example.test", "123456");
  assert.deepEqual(calls, [
    ["send", { email: "person@example.test", options: { shouldCreateUser: true } }],
    ["verify", { email: "person@example.test", token: "123456", type: "email" }],
  ]);
});

test("email OTP errors distinguish rate limits, expired codes, network, and fallback", () => {
  const { emailOtpErrorMessage } = load("lib/emailOtp.ts");
  assert.match(emailOtpErrorMessage({ status: 429 }), /Too many attempts/);
  assert.match(emailOtpErrorMessage({ message: "Token has expired" }), /invalid or expired/);
  assert.match(emailOtpErrorMessage({ message: "Failed to fetch" }), /network/);
  assert.match(emailOtpErrorMessage(new Error("unknown")), /temporarily unavailable/);
});

test("last email storage normalizes values and ignores storage failures", async () => {
  const values = new Map();
  const storage = {
    async getItem(key) { return values.get(key) ?? null; },
    async setItem(key, value) { values.set(key, value); },
    async removeItem(key) { values.delete(key); },
  };
  const emailOtp = load("lib/emailOtp.ts");
  const remembered = load("lib/lastEmailStorage.ts", {
    "@react-native-async-storage/async-storage": storage,
    "./emailOtp": emailOtp,
  });

  await remembered.lastEmailStorage.save(" Person@Example.Test ");
  assert.equal(await remembered.lastEmailStorage.get(), "person@example.test");
  await remembered.lastEmailStorage.clear();
  assert.equal(await remembered.lastEmailStorage.get(), "");

  const broken = load("lib/lastEmailStorage.ts", {
    "@react-native-async-storage/async-storage": {
      async getItem() { throw new Error("read failed"); },
      async setItem() { throw new Error("write failed"); },
      async removeItem() { throw new Error("remove failed"); },
    },
    "./emailOtp": emailOtp,
  }).lastEmailStorage;
  assert.equal(await broken.get(), "");
  await assert.doesNotReject(broken.save("person@example.test"));
  await assert.doesNotReject(broken.clear());
});

test("Supabase client uses SSR-safe storage and correct auth configuration", async () => {
  const originalUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  process.env.EXPO_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = "public-test-key";
  const clientOptions = [];
  const storage = {
    async getItem() { throw new Error("AsyncStorage must not be used during static render"); },
    async setItem() { throw new Error("AsyncStorage must not be used during static render"); },
    async removeItem() { throw new Error("AsyncStorage must not be used during static render"); },
  };
  const appStateListeners = [];
  const auth = {
    startAutoRefresh: async () => {},
    stopAutoRefresh: async () => {},
  };
  const loaded = load("lib/supabase.ts", {
    "react-native-url-polyfill/auto": {},
    "@react-native-async-storage/async-storage": storage,
    "@supabase/supabase-js": {
      createClient: (url, key, options) => {
        clientOptions.push({ url, key, options });
        return { auth };
      },
    },
    "react-native": {
      Platform: { OS: "web" },
      AppState: {
        currentState: "active",
        addEventListener: (event, listener) => {
          appStateListeners.push([event, listener]);
          return { remove() {} };
        },
      },
    },
  });
  try {
    assert.equal(clientOptions[0].url, "https://example.supabase.co");
    assert.equal(clientOptions[0].key, "public-test-key");
    assert.deepEqual({
      persistSession: clientOptions[0].options.auth.persistSession,
      autoRefreshToken: clientOptions[0].options.auth.autoRefreshToken,
      detectSessionInUrl: clientOptions[0].options.auth.detectSessionInUrl,
    }, {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    });
    assert.equal(await clientOptions[0].options.auth.storage.getItem("session"), null);
    await clientOptions[0].options.auth.storage.setItem("session", "value");
    await clientOptions[0].options.auth.storage.removeItem("session");
    assert.equal(appStateListeners.length, 0);
    assert.notEqual(loaded.getAuthStorage("ios", true), clientOptions[0].options.auth.storage);
  } finally {
    if (originalUrl === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    else process.env.EXPO_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = originalKey;
  }
});

test("native AppState starts and stops Supabase token refresh", () => {
  let listener;
  const calls = [];
  const dependencies = {
    "react-native-url-polyfill/auto": {},
    "@react-native-async-storage/async-storage": {},
    "@supabase/supabase-js": {
      createClient: () => ({
        auth: { startAutoRefresh() {}, stopAutoRefresh() {} },
      }),
    },
    "react-native": {
      Platform: { OS: "ios" },
      AppState: {
        currentState: "inactive",
        addEventListener: (_event, next) => {
          listener = next;
          return { remove() { calls.push("remove"); } };
        },
      },
    },
  };
  const previousUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const previousKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  process.env.EXPO_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = "public-test-key";
  try {
    const { configureNativeAuthRefresh } = load("lib/supabase.ts", dependencies);
    const client = {
      auth: {
        startAutoRefresh: () => calls.push("start"),
        stopAutoRefresh: () => calls.push("stop"),
      },
    };
    const unsubscribe = configureNativeAuthRefresh(client, "ios", "background");
    listener("active");
    listener("inactive");
    unsubscribe();
    assert.deepEqual(calls, ["stop", "start", "stop", "remove"]);
  } finally {
    if (previousUrl === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    else process.env.EXPO_PUBLIC_SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = previousKey;
  }
});

test("Supabase client is nullable when public variables are missing", () => {
  const previousUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const previousKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  const previousDev = global.__DEV__;
  delete process.env.EXPO_PUBLIC_SUPABASE_URL;
  delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  global.__DEV__ = true;
  const warnings = [];
  const previousWarn = console.warn;
  console.warn = (message) => warnings.push(message);
  try {
    let clientCreated = false;
    const loaded = load("lib/supabase.ts", {
      "react-native-url-polyfill/auto": {},
      "@react-native-async-storage/async-storage": {},
      "@supabase/supabase-js": { createClient() { clientCreated = true; } },
      "react-native": {
        Platform: { OS: "ios" },
        AppState: {
          currentState: "active",
          addEventListener() { throw new Error("must not configure refresh"); },
        },
      },
    });
    assert.equal(loaded.isSupabaseConfigured, false);
    assert.equal(loaded.supabase, null);
    assert.equal(clientCreated, false);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY/);
  } finally {
    console.warn = previousWarn;
    if (previousDev === undefined) delete global.__DEV__;
    else global.__DEV__ = previousDev;
    if (previousUrl !== undefined) process.env.EXPO_PUBLIC_SUPABASE_URL = previousUrl;
    if (previousKey !== undefined) process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = previousKey;
  }
});

test("auth provider signs out the local session only", async () => {
  const calls = [];
  const values = new Map();
  const remembered = load("lib/lastEmailStorage.ts", {
    "@react-native-async-storage/async-storage": {
      async getItem(key) { return values.get(key) ?? null; },
      async setItem(key, value) { values.set(key, value); },
      async removeItem(key) { values.delete(key); },
    },
    "./emailOtp": load("lib/emailOtp.ts"),
  }).lastEmailStorage;
  await remembered.save("person@example.test");
  const auth = {
    getSession: async () => ({ data: { session: null }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async (options) => { calls.push(options); return { error: null }; },
  };
  const { AuthProvider } = load("lib/auth.tsx", {
    "./supabase": { isSupabaseConfigured: true, supabase: { auth } },
    "./lastEmailStorage": { lastEmailStorage: remembered },
    "./localDataDeletion": { eraseLocalRaveOrbData: async () => {} },
    react: {
      createContext: () => ({ Provider: "AuthProvider" }),
      useContext: () => null,
      useEffect: () => {},
      useMemo: (factory) => factory(),
      useState: (initial) => [initial, () => {}],
    },
  });
  const element = AuthProvider({ children: "content" });
  await element.props.value.signOut();
  assert.deepEqual(calls, [{ scope: "local" }]);
  assert.equal(await remembered.get(), "person@example.test");
});

test("account deletion errors map to safe, actionable messages", () => {
  const {
    FunctionsFetchError,
    FunctionsHttpError,
    FunctionsRelayError,
  } = require("@supabase/supabase-js");
  const { accountDeletionErrorMessage } = load("lib/auth.tsx", {
    "./supabase": { isSupabaseConfigured: false, supabase: null },
    "./lastEmailStorage": { lastEmailStorage: {} },
    "./localDataDeletion": { eraseLocalRaveOrbData: async () => {} },
    react: {
      createContext: () => ({ Provider: "AuthProvider" }),
      useContext: () => null,
      useEffect: () => {},
      useMemo: (factory) => factory(),
      useState: (initial) => [initial, () => {}],
    },
  });

  assert.equal(
    accountDeletionErrorMessage(new FunctionsHttpError(new Response(null, { status: 401 }))),
    "Your session expired. Sign in again and retry.",
  );
  assert.equal(
    accountDeletionErrorMessage(new FunctionsHttpError(new Response(null, { status: 429 }))),
    "Too many attempts. Please wait and try again.",
  );
  assert.equal(
    accountDeletionErrorMessage(new FunctionsFetchError(new Error("offline"))),
    "Could not connect. Check your network and try again.",
  );
  assert.equal(
    accountDeletionErrorMessage(new FunctionsRelayError({ region: "test" })),
    "Could not connect. Check your network and try again.",
  );
  assert.equal(
    accountDeletionErrorMessage(new FunctionsHttpError(new Response(null, { status: 500 }))),
    "Account deletion failed. Please try again.",
  );
  assert.equal(
    accountDeletionErrorMessage(new Error("private service error")),
    "Account deletion failed. Please try again.",
  );
});

async function renderAccountActions(options = {}) {
  const events = [];
  const session = { access_token: "jwt", user: { id: "user-123" } };
  const client = {
    functions: {
      async invoke(name, init) {
        events.push(["invoke", name, init]);
        if (options.invokeError) return { data: null, error: options.invokeError };
        return { data: { deleted: true }, error: null };
      },
    },
    auth: {
      async signOut(init) {
        events.push(["signOut", init]);
        if (options.signOutThrows) throw new Error("session cleanup failed");
        return { error: options.signOutError ?? null };
      },
    },
  };
  const { AuthProvider } = load("lib/auth.tsx", {
    "./supabase": { isSupabaseConfigured: true, supabase: client },
    "./lastEmailStorage": {
      lastEmailStorage: { async clear() { events.push(["clearEmail"]); } },
    },
    "./localDataDeletion": {
      eraseLocalRaveOrbData: async () => { events.push(["eraseLocal"]); },
    },
    react: {
      createContext: () => ({ Provider: "AuthProvider" }),
      useContext: () => null,
      useEffect: () => {},
      useMemo: (factory) => factory(),
      useState: (() => {
        let index = 0;
        return (initial) => {
          const current = index++ === 0 ? session : initial;
          return [current, () => {}];
        };
      })(),
    },
  });
  return {
    actions: AuthProvider({ children: "content" }).props.value,
    events,
  };
}

test("account deletion changes local state only after the remote delete succeeds", async () => {
  const keepLocal = await renderAccountActions();
  await keepLocal.actions.deleteAccount(false);
  assert.deepEqual(keepLocal.events, [
    ["invoke", "delete-account", { method: "POST" }],
    ["clearEmail"],
    ["signOut", { scope: "local" }],
  ]);

  const eraseLocal = await renderAccountActions({ signOutThrows: true });
  await assert.doesNotReject(eraseLocal.actions.deleteAccount(true));
  assert.deepEqual(eraseLocal.events, [
    ["invoke", "delete-account", { method: "POST" }],
    ["eraseLocal"],
    ["clearEmail"],
    ["signOut", { scope: "local" }],
  ]);
});

test("account deletion failure leaves local data, remembered email, and session unchanged", async () => {
  const { FunctionsHttpError } = require("@supabase/supabase-js");
  const failure = await renderAccountActions({
    invokeError: new FunctionsHttpError(new Response(null, { status: 500 })),
  });
  await assert.rejects(
    failure.actions.deleteAccount(true),
    /Account deletion failed\. Please try again\./,
  );
  assert.deepEqual(failure.events, [
    ["invoke", "delete-account", { method: "POST" }],
  ]);
});

test("local erase removes only RaveOrb keys, prefix records, and managed media", async () => {
  const removed = [];
  const deletions = [];
  class Directory {
    constructor(...parts) {
      this.parts = parts;
      this.exists = true;
    }
    delete() { deletions.push(this.parts); }
  }
  const { eraseLocalRaveOrbData } = load("lib/localDataDeletion.ts", {
    "@react-native-async-storage/async-storage": {
      async getAllKeys() {
        return [
          "raveorb.nights.v1",
          "raveorb.nights.v1.backup-pre-migration",
          "raveorb.nights.v1.backup-pre-friends",
          "raveorb.preferences.v1",
          "raveorb.festival-plan.v1.event-1",
          "raveorb.night-of.v1.event-2",
          "raveorb.auth.last-email.v1",
          "other-app-key",
        ];
      },
      async multiRemove(keys) { removed.push(...keys); },
    },
    "expo-file-system": { Directory, Paths: { document: "document" } },
    "react-native": { Platform: { OS: "ios" } },
  });

  await eraseLocalRaveOrbData();
  assert.deepEqual(removed.sort(), [
    "raveorb.festival-plan.v1.event-1",
    "raveorb.night-of.v1.event-2",
    "raveorb.nights.v1",
    "raveorb.nights.v1.backup-pre-friends",
    "raveorb.nights.v1.backup-pre-migration",
    "raveorb.preferences.v1",
  ]);
  assert.deepEqual(deletions, [["document", "night-photos"], ["document", "night-audio"]]);
});

test("unconfigured auth provider is signed out, settled, and inert", async () => {
  const { AuthProvider } = load("lib/auth.tsx", {
    "./supabase": { isSupabaseConfigured: false, supabase: null },
    "./lastEmailStorage": { lastEmailStorage: {} },
    "./localDataDeletion": { eraseLocalRaveOrbData: async () => {} },
    react: {
      createContext: () => ({ Provider: "AuthProvider" }),
      useContext: () => null,
      useEffect: () => {},
      useMemo: (factory) => factory(),
      useState: (initial) => [initial, () => {}],
    },
  });
  const element = AuthProvider({ children: "content" });
  assert.equal(element.props.value.configured, false);
  assert.equal(element.props.value.session, null);
  assert.equal(element.props.value.user, null);
  assert.equal(element.props.value.loading, false);
  await assert.doesNotReject(element.props.value.signOut());
});

function findElements(element, predicate) {
  if (!element || typeof element !== "object") return [];
  if (Array.isArray(element)) return element.flatMap((item) => findElements(item, predicate));
  return [...(predicate(element) ? [element] : []), ...findElements(element.props?.children, predicate)];
}

function renderSignInScreen({
  auth,
  lastEmailStorage,
  routes,
  configured = true,
  backRoutes = [],
}) {
  const states = [];
  const refs = [];
  const effects = [];
  const registeredEffects = new Set();
  let stateIndex = 0;
  let refIndex = 0;
  let effectIndex = 0;
  const screen = load("screens/SignInScreen.tsx", {
    react: {
      useEffect(effect) {
        const index = effectIndex++;
        if (registeredEffects.has(index)) return;
        registeredEffects.add(index);
        effects.push(effect);
      },
      useRef(initial) {
        const index = refIndex++;
        if (!refs[index]) refs[index] = { current: initial };
        return refs[index];
      },
      useState(initial) {
        const index = stateIndex++;
        if (!(index in states)) states[index] = initial;
        return [states[index], (next) => {
          states[index] = typeof next === "function" ? next(states[index]) : next;
        }];
      },
    },
    "expo-router": { router: { replace: (path) => routes.push(path) } },
    "react-native": {
      ActivityIndicator: "ActivityIndicator",
      Pressable: "Pressable",
      Text: "Text",
      TextInput: "TextInput",
      View: "View",
      StyleSheet: { create: (styles) => styles },
    },
    "@expo/vector-icons": { Ionicons: () => null },
    "../components/Screen": { Screen: "Screen" },
    "../components/ScreenHeader": { ScreenHeader: "ScreenHeader" },
    "../lib/emailOtp": load("lib/emailOtp.ts"),
    "../lib/lastEmailStorage": { lastEmailStorage },
    "../lib/navigation": { goBackOrReplace(path) { backRoutes.push(path); } },
    "../lib/supabase": {
      isSupabaseConfigured: configured,
      supabase: configured ? { auth } : null,
    },
    "../theme/colors": { colors: {} },
    "../theme/spacing": { spacing: {} },
  });

  return {
    mount() {
      for (const effect of effects) effect();
    },
    render() {
      stateIndex = 0;
      refIndex = 0;
      effectIndex = 0;
      const tree = screen.default();
      return typeof tree.type === "function" ? tree.type(tree.props) : tree;
    },
  };
}

function elementByLabel(tree, label) {
  return findElements(tree, (element) =>
    element.props?.accessibilityLabel === label)[0];
}

async function flushPromises() {
  await new Promise((resolve) => setImmediate(resolve));
}

test("sign-in is unavailable with a working back action when unconfigured", () => {
  const backRoutes = [];
  const harness = renderSignInScreen({
    auth: {},
    lastEmailStorage: { get: async () => "", save: async () => {} },
    routes: [],
    configured: false,
    backRoutes,
  });
  const tree = harness.render();
  const messages = findElements(tree, (element) => element.type === "Text");
  assert.equal(messages.some((element) => element.props.children === "Sign-in is unavailable."), true);
  assert.equal(elementByLabel(tree, "Email address"), undefined);

  const header = findElements(tree, (element) => element.type === "ScreenHeader")[0];
  header.props.onBack();
  assert.deepEqual(backRoutes, ["/my-raveorb"]);
});

test("sign-in pre-fills the remembered email without overwriting user edits", async () => {
  let resolveEmail;
  const rememberedEmail = new Promise((resolve) => { resolveEmail = resolve; });
  const harness = renderSignInScreen({
    auth: {},
    lastEmailStorage: {
      get: () => rememberedEmail,
      save: async () => {},
    },
    routes: [],
  });
  harness.render();
  harness.mount();

  const prefilled = renderSignInScreen({
    auth: {},
    lastEmailStorage: { get: async () => "person@example.test", save: async () => {} },
    routes: [],
  });
  prefilled.render();
  prefilled.mount();
  await flushPromises();
  assert.equal(
    elementByLabel(prefilled.render(), "Email address").props.value,
    "person@example.test",
  );

  const edited = elementByLabel(harness.render(), "Email address");
  edited.props.onChangeText("edited@example.test");
  resolveEmail("remembered@example.test");
  await flushPromises();
  assert.equal(
    elementByLabel(harness.render(), "Email address").props.value,
    "edited@example.test",
  );
});

test("sign-in remembers email only after successful verification and survives storage failure", async () => {
  const saved = [];
  const routes = [];
  const auth = {
    signInWithOtp: async () => ({ error: null }),
    verifyOtp: async () => ({ error: null }),
  };
  const harness = renderSignInScreen({
    auth,
    lastEmailStorage: {
      get: async () => "",
      save: async (email) => saved.push(email),
    },
    routes,
  });
  harness.render();
  harness.mount();
  elementByLabel(harness.render(), "Email address").props.onChangeText(" Person@Example.Test ");
  elementByLabel(harness.render(), "Send sign-in code").props.onPress();
  await flushPromises();
  assert.deepEqual(saved, []);
  elementByLabel(harness.render(), "Six-digit sign-in code").props.onChangeText("123456");
  elementByLabel(harness.render(), "Verify sign-in code").props.onPress();
  await flushPromises();
  assert.deepEqual(saved, ["person@example.test"]);
  assert.deepEqual(routes, ["/my-raveorb"]);

  const failedVerification = renderSignInScreen({
    auth: {
      signInWithOtp: async () => ({ error: null }),
      verifyOtp: async () => ({ error: new Error("invalid") }),
    },
    lastEmailStorage: {
      get: async () => "",
      save: async (email) => saved.push(email),
    },
    routes: [],
  });
  failedVerification.render();
  failedVerification.mount();
  elementByLabel(failedVerification.render(), "Email address").props.onChangeText("failed@example.test");
  elementByLabel(failedVerification.render(), "Send sign-in code").props.onPress();
  await flushPromises();
  elementByLabel(failedVerification.render(), "Six-digit sign-in code").props.onChangeText("123456");
  elementByLabel(failedVerification.render(), "Verify sign-in code").props.onPress();
  await flushPromises();
  assert.deepEqual(saved, ["person@example.test"]);

  const failingStorage = load("lib/lastEmailStorage.ts", {
    "@react-native-async-storage/async-storage": {
      async getItem() { throw new Error("read unavailable"); },
      async setItem() { throw new Error("write unavailable"); },
      async removeItem() { throw new Error("remove unavailable"); },
    },
    "./emailOtp": load("lib/emailOtp.ts"),
  }).lastEmailStorage;
  const storageFailureRoutes = [];
  const storageFailure = renderSignInScreen({
    auth: {
      signInWithOtp: async () => ({ error: null }),
      verifyOtp: async () => ({ error: null }),
    },
    lastEmailStorage: failingStorage,
    routes: storageFailureRoutes,
  });
  storageFailure.render();
  storageFailure.mount();
  elementByLabel(storageFailure.render(), "Email address").props.onChangeText("saved@example.test");
  elementByLabel(storageFailure.render(), "Send sign-in code").props.onPress();
  await flushPromises();
  elementByLabel(storageFailure.render(), "Six-digit sign-in code").props.onChangeText("123456");
  elementByLabel(storageFailure.render(), "Verify sign-in code").props.onPress();
  await flushPromises();
  assert.deepEqual(storageFailureRoutes, ["/my-raveorb"]);
});

function renderMyRaveOrb(auth) {
  const component = () => null;
  const screen = load("screens/MyRaveOrbScreen.tsx", {
    react: {
      useCallback: (fn) => fn,
      useMemo: (fn) => fn(),
      useRef: (initial) => ({ current: initial }),
      useState: (initial) => [initial, () => {}],
    },
    "expo-router": { router: { push() {} }, useFocusEffect() {} },
    "react-native": {
      ActivityIndicator: "ActivityIndicator", Pressable: "Pressable", ScrollView: "ScrollView",
      Modal: "Modal", Switch: "Switch", Text: "Text", TextInput: "TextInput", View: "View",
      StyleSheet: { create: (styles) => styles },
    },
    "@expo/vector-icons": { Ionicons: component },
    "../components/ArtistLinks": {}, "../components/FriendLinks": {},
    "../components/EmptyState": { EmptyState: component },
    "../components/Screen": { Screen: component },
    "../components/ScreenHeader": { ScreenHeader: component },
    "../lib/auth": { useAuth: () => auth },
    "../lib/eventFormatting": {}, "../lib/discoveryLocation": {}, "../lib/formatCurrency": {},
    "../lib/navigation": {}, "../lib/nightStats": {
      calculateProfileStats: () => ({ years: [], stats: {} }),
      calculateNightStats: () => ({}),
    },
    "../lib/nightsStorage": {}, "../lib/sampleNights": {}, "../lib/sampleFestival": {},
    "../lib/festivalPlannerStorage": {}, "../lib/showAlert": {}, "../lib/beaconDevOverrides": {
      useBeaconDevOverrides: () => ({ forceWindow: false, forceAfterEvent: false }),
      setBeaconDevOverride() {},
    },
    "../services/eventsRepository": {}, "../theme/colors": { colors: {} },
    "../theme/spacing": { spacing: { sm: 8, lg: 16, xxl: 32 } },
  });
  const previous = global.__DEV__;
  global.__DEV__ = false;
  try { return screen.default(); }
  finally {
    if (previous === undefined) delete global.__DEV__;
    else global.__DEV__ = previous;
  }
}

test("My RaveOrb offers sign-in signed out and account sign-out signed in", () => {
  const signedOut = renderMyRaveOrb({ configured: true, user: null, loading: false, signOut: async () => {} });
  const signIn = findElements(signedOut, (element) => element.props?.label === "Sign in")[0];
  assert.equal(signIn.props.value, "Optional");
  assert.equal(typeof signIn.props.onPress, "function");

  const unavailable = renderMyRaveOrb({
    configured: false,
    user: null,
    loading: false,
    signOut: async () => {},
  });
  const unavailableRow = findElements(unavailable, (element) => element.props?.label === "Sign in")[0];
  assert.equal(unavailableRow.props.value, "Unavailable");
  assert.equal(unavailableRow.props.onPress, undefined);

  let signOuts = 0;
  const signedIn = renderMyRaveOrb({
    configured: true,
    user: { email: "person@example.test" },
    loading: false,
    signOut: async () => { signOuts++; },
  });
  const account = findElements(signedIn, (element) => element.props?.label === "Account")[0];
  assert.equal(account.props.value, "person@example.test");
  const button = findElements(signedIn, (element) => element.props?.label === "Sign out")[0];
  button.props.onPress();
  assert.equal(signOuts, 1);
});

function renderInteractiveMyRaveOrb(auth) {
  const states = [];
  let stateIndex = 0;
  const component = () => null;
  const screen = load("screens/MyRaveOrbScreen.tsx", {
    react: {
      useCallback: (fn) => fn,
      useMemo: (fn) => fn(),
      useRef: (initial) => ({ current: initial }),
      useState(initial) {
        const index = stateIndex++;
        if (!(index in states)) states[index] = initial;
        return [states[index], (next) => {
          states[index] = typeof next === "function" ? next(states[index]) : next;
        }];
      },
    },
    "expo-router": { router: { push() {} }, useFocusEffect() {} },
    "react-native": {
      ActivityIndicator: "ActivityIndicator", Pressable: "Pressable", ScrollView: "ScrollView",
      Modal: "Modal", Switch: "Switch", Text: "Text", TextInput: "TextInput", View: "View",
      StyleSheet: { create: (styles) => styles },
    },
    "@expo/vector-icons": { Ionicons: component },
    "../components/ArtistLinks": {}, "../components/FriendLinks": {},
    "../components/EmptyState": { EmptyState: component },
    "../components/Screen": { Screen: component },
    "../components/ScreenHeader": { ScreenHeader: component },
    "../lib/auth": { useAuth: () => auth },
    "../lib/eventFormatting": {}, "../lib/discoveryLocation": {}, "../lib/formatCurrency": {},
    "../lib/navigation": {}, "../lib/nightStats": {
      calculateProfileStats: () => ({ years: [], stats: {} }),
      calculateNightStats: () => ({}),
    },
    "../lib/nightsStorage": {}, "../lib/sampleNights": {}, "../lib/sampleFestival": {},
    "../lib/festivalPlannerStorage": {}, "../lib/showAlert": {}, "../lib/beaconDevOverrides": {
      useBeaconDevOverrides: () => ({ forceWindow: false, forceAfterEvent: false }),
      setBeaconDevOverride() {},
    },
    "../services/eventsRepository": {}, "../theme/colors": { colors: {} },
    "../theme/spacing": { spacing: { sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } },
  });
  const previous = global.__DEV__;
  global.__DEV__ = false;
  return {
    render() {
      stateIndex = 0;
      return screen.default();
    },
    restore() {
      if (previous === undefined) delete global.__DEV__;
      else global.__DEV__ = previous;
    },
  };
}

test("account deletion confirmation requires DELETE and erases data only when selected", async () => {
  for (const eraseSelected of [false, true]) {
    const deletions = [];
    const harness = renderInteractiveMyRaveOrb({
      configured: true,
      user: { email: "person@example.test" },
      loading: false,
      signOut: async () => {},
      deleteAccount: async (erase) => { deletions.push(erase); },
    });
    try {
      const open = findElements(harness.render(), (element) =>
        element.props?.label === "Delete account")[0];
      open.props.onPress();

      let tree = harness.render();
      const checkbox = elementByLabel(tree, "Also erase RaveOrb data on this device");
      assert.equal(checkbox.props.accessibilityState.checked, false);
      const confirm = findElements(tree, (element) =>
        element.props?.label === "Permanently delete account")[0];
      assert.equal(confirm.props.disabled, true);

      const confirmation = elementByLabel(tree, "Type DELETE to confirm account deletion");
      confirmation.props.onChangeText("delete");
      tree = harness.render();
      assert.equal(findElements(tree, (element) =>
        element.props?.label === "Permanently delete account")[0].props.disabled, true);
      confirmation.props.onChangeText(" DELETE ");
      tree = harness.render();
      assert.equal(findElements(tree, (element) =>
        element.props?.label === "Permanently delete account")[0].props.disabled, false);

      if (eraseSelected) {
        checkbox.props.onPress();
        tree = harness.render();
        assert.equal(
          elementByLabel(tree, "Also erase RaveOrb data on this device")
            .props.accessibilityState.checked,
          true,
        );
      }
      findElements(tree, (element) =>
        element.props?.label === "Permanently delete account")[0].props.onPress();
      await flushPromises();
      assert.deepEqual(deletions, [eraseSelected]);
    } finally {
      harness.restore();
    }
  }
});

test("sign-in route is a thin export and Screen owns the top edge", () => {
  const route = fs.readFileSync(path.resolve(__dirname, "../src/app/sign-in.tsx"), "utf8");
  assert.match(route, /screens\/SignInScreen/);
  const screen = fs.readFileSync(path.resolve(__dirname, "../src/screens/SignInScreen.tsx"), "utf8");
  assert.match(screen, /edges=\{\["left", "right", "bottom"\]\}/);
  assert.doesNotMatch(screen, /edges=\{[^}]*"top"/);
  assert.match(screen, /from "expo-router"/);
});
