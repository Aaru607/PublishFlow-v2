let impl;

function load() {
  if (impl) return impl;
  if (process.env.DATA_DRIVER === 'supabase') {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error('DATA_DRIVER=supabase requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
    }
    impl = require('./supabase');
  } else {
    impl = require('./memory');
  }
  return impl;
}

module.exports = new Proxy({}, {
  get(_target, prop) {
    const store = load();
    const value = store[prop];
    return typeof value === 'function' ? value.bind(store) : value;
  },
});
