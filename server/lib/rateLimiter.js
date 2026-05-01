const LIMIT_SCRIPT = `
  local current = redis.call('INCR', KEYS[1])
  if current == 1 then
    redis.call('PEXPIRE', KEYS[1], ARGV[1])
  end
  local ttl = redis.call('PTTL', KEYS[1])
  return { current, ttl }
`;

async function consumeRateLimit(redisClient, { key, limit, windowMs }) {
  const result = await redisClient.eval(LIMIT_SCRIPT, {
    keys: [key],
    arguments: [String(windowMs)],
  });

  const current = Number(result[0]);
  const ttl = Number(result[1]);

  return {
    allowed: current <= limit,
    current,
    remaining: Math.max(0, limit - current),
    resetAt: ttl > 0 ? Date.now() + ttl : Date.now() + windowMs,
  };
}

module.exports = { consumeRateLimit };
