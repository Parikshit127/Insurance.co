import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IdentityService } from '../application/identity.service';
import { AuthService } from '../application/auth.service';
import { Public, Ctx } from '../../../common/decorators';
import { ZodValidationPipe } from '../../../common/pipes';
import { RequestContext } from '../../../common/types/request-context';
import { UnauthorizedError } from '../../../common/errors/domain.error';
import { LoginInput } from '@insurance-os/contracts';

@ApiTags('auth')
@Controller('v1/auth')
export class AuthController {
  constructor(
    private readonly identity: IdentityService,
    private readonly auth: AuthService,
  ) {}

  @Post('login')
  @Public()
  async login(@Body(new ZodValidationPipe(LoginInput)) dto: LoginInput) {
    const user = await this.identity.validateCredentials(dto.email, dto.password);
    if (!user) throw new UnauthorizedError('AUTH_INVALID_CREDENTIALS');

    const token = await this.auth.issue(user.id);
    return {
      token,
      user: { id: user.id, email: user.email, displayName: user.displayName },
    };
  }

  @Get('me')
  me(@Ctx() ctx: RequestContext) {
    return this.identity.me(ctx);
  }
}
