// Use fresh local origins on every run. No browsing data or saved site list is needed.
const { randomUUID } = require('node:crypto');
const { lookup } = require('node:dns/promises');
const { once } = require('node:events');

const hosts = ['source', 'target'].map(name => name + '-' + randomUUID().slice(0, 10) + '.localhost');
const patterns = hosts.map(host => 'http://' + host + '/*');

async function startFixtures(server) {
  const { address } = await lookup('localhost', { family: 4 });
  if (!address.startsWith('127.')) throw new Error('Local tests require a loopback address');
  server.listen(0, address);
  await once(server, 'listening');
  return hosts.map(host => 'http://' + host + ':' + server.address().port);
}

module.exports = { startFixtures, patterns };
