// In-memory limits for a single hosted instance. The global limit also bounds
// traffic when a client supplies an untrustworthy forwarding header.
export function createLimiter() {
  const clients = new Map();
  const global = {};
  function available(bucket, now, minuteLimit, hourLimit) {
    bucket.minute = bucket.minute.filter(x => x > now - 60000);
    bucket.hour = bucket.hour.filter(x => x > now - 3600000);
    return bucket.minute.length < minuteLimit && bucket.hour.length < hourLimit;
  }
  function record(bucket, now) { bucket.minute.push(now); bucket.hour.push(now); }
  return (client, light = false, now = Date.now()) => {
    // Separate lightweight image requests from expensive processing.
    const group = light ? 'image' : 'job';
    const key = group + ':' + client;
    if (!clients.has(key)) {
      if (clients.size >= 5000) clients.delete(clients.keys().next().value);
      clients.set(key, { minute: [], hour: [] });
    }
    const bucket = clients.get(key);
    const globalKey = light ? 'image' : 'job';
    const g = global[globalKey] ||= { minute: [], hour: [] };
    if (!available(g, now, light ? 240 : 30, light ? 12000 : 300) ||
        !available(bucket, now, light ? 100 : 12, light ? 1200 : 80)) return false;
    record(g, now); record(bucket, now); return true;
  };
}
