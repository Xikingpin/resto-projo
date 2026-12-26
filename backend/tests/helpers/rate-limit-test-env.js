if (process.env.NODE_ENV !== 'test') {
  throw new Error(
    'Rate-limit test overrides may only be loaded with NODE_ENV=test.',
  );
}

// Stable, isolated thresholds for backend integration tests.
// These values are applied only by the backend test commands.
const testRateLimitConfiguration = {
  TRUSTED_PROXY_CIDRS: '',
  AUTH_LOGIN_IP_POINTS: '10',
  AUTH_LOGIN_IP_DURATION_SECONDS: '60',
  AUTH_REGISTER_IP_POINTS: '2',
  AUTH_REGISTER_IP_DURATION_SECONDS: '60',
  AUTH_LOGIN_FAILURE_POINTS: '2',
  AUTH_LOGIN_FAILURE_DURATION_SECONDS: '1',
  ARGON2_MAX_CONCURRENT_OPERATIONS: '2',
  ARGON2_MAX_QUEUED_OPERATIONS: '8',
};

for (const [name, value] of Object.entries(testRateLimitConfiguration)) {
  process.env[name] = value;
}
