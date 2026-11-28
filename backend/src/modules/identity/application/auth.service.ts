import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SignJWT, jwtVerify } from 'jose';
import { UnauthorizedError } from '../../../common/errors/domain.error';

export interface SessionClaims {
  sub: string;
}

@Injectable()
export class AuthService {
  private readonly secret: Uint8Array;

  constructor(config: ConfigService) {
    this.secret = new TextEncoder().encode(config.get<string>('JWT_SECRET'));
  }

  async issue(userId: string): Promise<string> {
    return new SignJWT({ sub: userId })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('12h')
      .sign(this.secret);
  }

  async verify(token: string): Promise<SessionClaims> {
    try {
      const { payload } = await jwtVerify(token, this.secret);
      if (typeof payload.sub !== 'string') {
        throw new UnauthorizedError('AUTH_TOKEN_INVALID');
      }
      return { sub: payload.sub };
    } catch (err) {
      if (err instanceof UnauthorizedError) throw err;
      const code = err instanceof Error && err.name === 'JWTExpired' ? 'AUTH_TOKEN_EXPIRED' : 'AUTH_TOKEN_INVALID';
      throw new UnauthorizedError(code);
    }
  }
}
