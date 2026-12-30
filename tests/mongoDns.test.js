import dns from 'node:dns';
import { getMongoDnsServers } from '../src/config/env.js';
import {
  configureMongoDnsServers,
  connectDatabase,
  closeDatabase,
  getDbIfConnected,
} from '../src/config/database.js';

/**
 * MONGODB_DNS_SERVERS configuration tests.
 *
 * These never touch the network: they verify parsing/validation and
 * that dns.setServers() is applied (or deliberately not applied).
 * The process-wide DNS server list and env var are restored after
 * every test so other suites are unaffected.
 */
describe('MongoDB DNS server configuration (MONGODB_DNS_SERVERS)', () => {
  const originalEnvValue = process.env.MONGODB_DNS_SERVERS;
  const originalServers = dns.getServers();

  afterEach(async () => {
    await closeDatabase();
    if (originalEnvValue === undefined) delete process.env.MONGODB_DNS_SERVERS;
    else process.env.MONGODB_DNS_SERVERS = originalEnvValue;
    if (originalServers.length > 0) dns.setServers(originalServers);
  });

  it('applies custom DNS servers from the environment', () => {
    process.env.MONGODB_DNS_SERVERS = '8.8.8.8, 8.8.4.4';
    expect(getMongoDnsServers()).toEqual(['8.8.8.8', '8.8.4.4']);

    const applied = configureMongoDnsServers();
    expect(applied).toEqual(['8.8.8.8', '8.8.4.4']);
    expect(dns.getServers()).toEqual(['8.8.8.8', '8.8.4.4']);
  });

  it('de-duplicates repeated entries', () => {
    process.env.MONGODB_DNS_SERVERS = '8.8.8.8,8.8.8.8, 1.1.1.1';
    expect(getMongoDnsServers()).toEqual(['8.8.8.8', '1.1.1.1']);
  });

  it('preserves system DNS when the variable is unset or empty', () => {
    delete process.env.MONGODB_DNS_SERVERS;
    expect(getMongoDnsServers()).toEqual([]);
    expect(configureMongoDnsServers()).toEqual([]);
    expect(dns.getServers()).toEqual(originalServers);

    process.env.MONGODB_DNS_SERVERS = '   ';
    expect(getMongoDnsServers()).toEqual([]);
    expect(configureMongoDnsServers()).toEqual([]);
    expect(dns.getServers()).toEqual(originalServers);
  });

  it('rejects invalid DNS server entries with a clear configuration error', () => {
    process.env.MONGODB_DNS_SERVERS = 'not-an-ip';
    expect(() => getMongoDnsServers()).toThrow(/MONGODB_DNS_SERVERS/);
    expect(() => configureMongoDnsServers()).toThrow(/MONGODB_DNS_SERVERS/);
    // Failed validation must not mutate the resolver.
    expect(dns.getServers()).toEqual(originalServers);

    process.env.MONGODB_DNS_SERVERS = '8.8.8.8,256.1.1.1';
    expect(() => getMongoDnsServers()).toThrow(/MONGODB_DNS_SERVERS/);
    expect(dns.getServers()).toEqual(originalServers);
  });

  it('accepts an explicit server list override and validates it the same way', () => {
    expect(configureMongoDnsServers(['1.1.1.1', '8.8.4.4'])).toEqual(['1.1.1.1', '8.8.4.4']);
    expect(dns.getServers()).toEqual(['1.1.1.1', '8.8.4.4']);

    expect(() => configureMongoDnsServers(['bogus'])).toThrow(/MONGODB_DNS_SERVERS/);
    // Previous valid configuration remains in effect after a rejected override.
    expect(dns.getServers()).toEqual(['1.1.1.1', '8.8.4.4']);
  });

  it('connectDatabase rejects invalid MONGODB_DNS_SERVERS before connecting', async () => {
    process.env.MONGODB_DNS_SERVERS = 'not-an-ip';
    await expect(
      connectDatabase({
        uri: 'mongodb://127.0.0.1:1/studiospace-dns-test',
        dbName: 'studiospace-dns-test',
        connectionAttempts: 1,
        retryBackoffMs: 0,
      })
    ).rejects.toThrow(/MONGODB_DNS_SERVERS/);
    expect(getDbIfConnected()).toBeNull();
  });
});
