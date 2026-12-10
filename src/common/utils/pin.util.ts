import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';

export interface HashedPinResult {
  pin_hash: string;
  pin_salt: string;
  offline_pin_verifier: string;
}

export class PinUtil {
  private static readonly BCRYPT_ROUNDS = 10;
  static readonly PBKDF2_ITERATIONS = 10000;
  static readonly PBKDF2_KEYLEN = 32;
  static readonly PBKDF2_DIGEST = 'sha256';

  static isValidFormat(pin: string): boolean {
    return /^\d{6}$/.test(pin);
  }

  static computeOfflineVerifier(pin: string, salt: string): string {
    return crypto
      .pbkdf2Sync(
        pin,
        salt,
        this.PBKDF2_ITERATIONS,
        this.PBKDF2_KEYLEN,
        this.PBKDF2_DIGEST,
      )
      .toString('hex');
  }

  static async hashPin(pin: string): Promise<HashedPinResult> {
    const pin_salt = crypto.randomBytes(16).toString('hex');
    const pin_hash = await bcrypt.hash(pin, this.BCRYPT_ROUNDS);
    const offline_pin_verifier = this.computeOfflineVerifier(pin, pin_salt);

    return {
      pin_hash,
      pin_salt,
      offline_pin_verifier,
    };
  }

  static async comparePin(pin: string, pinHash: string): Promise<boolean> {
    return bcrypt.compare(pin, pinHash);
  }

  static verifyOfflineVerifier(
    pin: string,
    pinSalt: string,
    expectedVerifier: string,
  ): boolean {
    const computed = Buffer.from(this.computeOfflineVerifier(pin, pinSalt), 'hex');
    const expected = Buffer.from(expectedVerifier, 'hex');
    if (computed.length !== expected.length) {
      return false;
    }
    return crypto.timingSafeEqual(computed, expected);
  }
}
