// Real stdio MCP server against a local HTTP fixture; no marketplace requests.
import assert from 'node:assert/strict';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
const requests = [];
const fixture = http.createServer(async (req, res) => {
  let body = ''; for await (const chunk of req) body += chunk;
  requests.push({ method: req.method, url: req.url, body: body ? JSON.parse(body) : null, auth: req.headers.authorization });
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ task_id: 42, status: 'running' }));
});
await new Promise(resolve => fixture.listen(0, '127.0.0.1', resolve));
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL('../dist/index.js', import.meta.url))],
  env: { ...process.env, FLUF_API_TOKEN: 'synthetic-local-only', FLUF_BASE_URL: `http://127.0.0.1:${fixture.address().port}` },
  stderr: 'pipe',
});
const client = new Client({ name: 'task-tests', version: '1.0.0' });
try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  const taskTools = tools.filter(t => t.name.includes('crosslisting_task'));
  assert.equal(taskTools.length, 4);
  const start = taskTools.find(t => t.name === 'start_crosslisting_task');
  assert.equal(start.inputSchema.properties.product_ids.items.type, 'integer');
  assert.equal(start.inputSchema.properties.product_ids.maxItems, 100);
  assert.equal(start.inputSchema.properties.daily_limit.maximum, 100);
  for (const t of taskTools) assert.equal(t.annotations.readOnlyHint, t.name === 'get_crosslisting_tasks');
  const args = { product_ids: [11], connection_id: 9, daily_limit: 2, expires_in_days: 1, confirmed: true };
  const failed = async (name, args) => {
    const before = requests.length;
    let refused = false;
    try { const r = await client.callTool({ name, arguments: args }); refused = r.isError === true; }
    catch { refused = true; }
    assert.ok(refused); assert.equal(requests.length, before, 'invalid input never reaches HTTP');
  };
  await failed('start_crosslisting_task', { ...args, confirmed: false });
  await failed('start_crosslisting_task', { ...args, confirmed: 'true' });
  await failed('start_crosslisting_task', { ...args, product_ids: [1.5] });
  await failed('start_crosslisting_task', { ...args, product_ids: Array(101).fill(11) });
  await failed('start_crosslisting_task', { ...args, daily_limit: 101 });
  await failed('get_crosslisting_tasks', { task_id: -1 });
  await failed('stop_crosslisting_task', { task_id: 42, action: 'resume' });
  await failed('resume_crosslisting_task', { task_id: 42, confirmed: false });
  await client.callTool({ name: 'start_crosslisting_task', arguments: args });
  assert.deepEqual(requests.at(-1), { method: 'POST', url: '/wp-json/fc/api/v1/crosslisting-tasks', body: args, auth: 'Bearer synthetic-local-only' });
  await client.callTool({ name: 'get_crosslisting_tasks', arguments: { task_id: 42, offset: 0, limit: 30 } });
  assert.equal(requests.at(-1).url, '/wp-json/fc/api/v1/crosslisting-tasks/42?offset=0&limit=30');
  await client.callTool({ name: 'get_crosslisting_tasks', arguments: {} });
  assert.equal(requests.at(-1).url, '/wp-json/fc/api/v1/crosslisting-tasks');
  for (const action of ['pause', 'cancel']) {
    await client.callTool({ name: 'stop_crosslisting_task', arguments: { task_id: 42, action } });
    assert.equal(requests.at(-1).url, `/wp-json/fc/api/v1/crosslisting-tasks/42/${action}`);
  }
  await client.callTool({ name: 'resume_crosslisting_task', arguments: { task_id: 42, confirmed: true } });
  assert.deepEqual(requests.at(-1).body, { confirmed: true });
  assert.equal(requests.at(-1).url, '/wp-json/fc/api/v1/crosslisting-tasks/42/resume');
  console.log('PASS: stdio discovery, schemas, confirmation, validation and all six REST operations');
} finally {
  await client.close();
  await new Promise(resolve => fixture.close(resolve));
}
