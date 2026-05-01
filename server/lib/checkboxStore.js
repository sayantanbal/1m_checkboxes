const STATE_KEY = "checkbox:state:v1";
const COUNT_KEY = "checkbox:count:v1";

const APPLY_TOGGLE_SCRIPT = `
  local current = redis.call('GETBIT', KEYS[1], ARGV[1])
  local desired = tonumber(ARGV[2])
  local changed = 0

  if current ~= desired then
    redis.call('SETBIT', KEYS[1], ARGV[1], desired)
    changed = 1
    if desired == 1 then
      redis.call('INCR', KEYS[2])
    else
      local existing = tonumber(redis.call('GET', KEYS[2]) or '0')
      if existing > 0 then
        redis.call('DECR', KEYS[2])
      end
    end
  end

  local updated = redis.call('GETBIT', KEYS[1], ARGV[1])
  local count = tonumber(redis.call('GET', KEYS[2]) or '0')
  return { current, updated, changed, count }
`;

async function getCheckboxWindow(redisClient, { startIndex, endIndex }) {
  const pipeline = redisClient.multi();
  for (let index = startIndex; index <= endIndex; index += 1) {
    pipeline.getBit(STATE_KEY, index);
  }

  const rows = await pipeline.exec();
  return rows.map(([error, value]) => {
    if (error) {
      throw error;
    }

    return Number(value) === 1;
  });
}

async function applyCheckboxState(redisClient, { index, desired }) {
  const result = await redisClient.eval(APPLY_TOGGLE_SCRIPT, {
    keys: [STATE_KEY, COUNT_KEY],
    arguments: [String(index), desired ? "1" : "0"],
  });

  return {
    previous: Number(result[0]) === 1,
    current: Number(result[1]) === 1,
    changed: Number(result[2]) === 1,
    checkedCount: Number(result[3]),
  };
}

async function getStats(redisClient) {
  const checkedCount = Number((await redisClient.get(COUNT_KEY)) || 0);
  return { checkedCount };
}

module.exports = {
  applyCheckboxState,
  getCheckboxWindow,
  getStats,
  STATE_KEY,
  COUNT_KEY,
};
