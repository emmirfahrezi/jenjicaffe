import { PinUtil } from './pin.util';

describe('PinUtil', () => {
  it('validates 6-digit numeric PIN format strictly', () => {
    expect(PinUtil.isValidFormat('123456')).toBe(true);
    expect(PinUtil.isValidFormat('000999')).toBe(true);
    expect(PinUtil.isValidFormat('12345')).toBe(false);
    expect(PinUtil.isValidFormat('1234567')).toBe(false);
    expect(PinUtil.isValidFormat('12345a')).toBe(false);
    expect(PinUtil.isValidFormat('')).toBe(false);
  });

  it('hashes PIN for both online bcrypt and offline PBKDF2 verification', async () => {
    const result = await PinUtil.hashPin('333333');

    expect(result.pin_hash).toBeDefined();
    expect(result.pin_salt).toHaveLength(32);
    expect(result.offline_pin_verifier).toHaveLength(64);

    // Online bcrypt verification
    await expect(PinUtil.comparePin('333333', result.pin_hash)).resolves.toBe(true);
    await expect(PinUtil.comparePin('444444', result.pin_hash)).resolves.toBe(false);

    // Offline PBKDF2 verification
    expect(
      PinUtil.verifyOfflineVerifier('333333', result.pin_salt, result.offline_pin_verifier),
    ).toBe(true);
    expect(
      PinUtil.verifyOfflineVerifier('999999', result.pin_salt, result.offline_pin_verifier),
    ).toBe(false);
  });
});
