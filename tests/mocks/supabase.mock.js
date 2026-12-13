const defaultSession = {
  access_token: 'test-access-token',
  refresh_token: 'test-refresh-token',
  expires_in: 3600,
  token_type: 'bearer',
  user: { id: 'test-user-id' }
};

export const supabaseMockState = {
  session: { ...defaultSession },
  records: [],
  pushed: [],
  pushError: null,
  pullError: null,
  onPush: null,
  serverTime: '2026-12-09T00:00:00.000Z',
  joinResult: null,
  joinError: null,
  authorized: true,
  verifyOtpArgs: null,
  invokeArgs: null
};

export function resetSupabaseMock() {
  supabaseMockState.session = { ...defaultSession };
  supabaseMockState.records = [];
  supabaseMockState.pushed = [];
  supabaseMockState.pushError = null;
  supabaseMockState.pullError = null;
  supabaseMockState.onPush = null;
  supabaseMockState.serverTime = '2026-12-09T00:00:00.000Z';
  supabaseMockState.joinResult = null;
  supabaseMockState.joinError = null;
  supabaseMockState.authorized = true;
  supabaseMockState.verifyOtpArgs = null;
  supabaseMockState.invokeArgs = null;
}

function createQuery() {
  let operation = 'pull';
  let upsertRows = [];
  const query = {
    upsert(rows) {
      operation = 'push';
      upsertRows = rows;
      supabaseMockState.pushed.push(...rows);
      return query;
    },
    select() {
      return query;
    },
    eq() {
      return query;
    },
    order() {
      return query;
    },
    limit() {
      return query;
    },
    gte() {
      return query;
    },
    then(resolve, reject) {
      const result = async () => {
        if (operation === 'push') {
          await supabaseMockState.onPush?.(upsertRows);
          return {
            data: upsertRows.map((row) => ({ updated_at: row.updated_at })),
            error: supabaseMockState.pushError
          };
        }
        return { data: supabaseMockState.records, error: supabaseMockState.pullError };
      };
      return result().then(resolve, reject);
    }
  };
  return query;
}

const client = {
  auth: {
    async getSession() {
      return { data: { session: supabaseMockState.session }, error: null };
    },
    async verifyOtp(options) {
      supabaseMockState.verifyOtpArgs = options;
      supabaseMockState.session = { ...defaultSession };
      return { data: { session: supabaseMockState.session }, error: null };
    },
    async signOut() {
      supabaseMockState.session = null;
      return { error: null };
    },
    startAutoRefresh() {}
  },
  functions: {
    async invoke(functionName, options) {
      supabaseMockState.invokeArgs = { functionName, options };
      return { data: supabaseMockState.joinResult, error: supabaseMockState.joinError };
    }
  },
  from() {
    return createQuery();
  },
  async rpc(fnName) {
    if (fnName === 'check_shg_member_access') {
      return { data: supabaseMockState.authorized, error: null };
    }
    return { data: supabaseMockState.serverTime, error: null };
  },
  channel() {
    return {
      on() {
        return this;
      },
      subscribe(callback) {
        callback?.('SUBSCRIBED', null);
        return this;
      }
    };
  },
  async removeChannel() {
    return 'ok';
  }
};

export function createClient() {
  return client;
}
