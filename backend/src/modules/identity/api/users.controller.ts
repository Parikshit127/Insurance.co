import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IdentityService } from '../application/identity.service';
import { RequirePermission, Ctx } from '../../../common/decorators';
import { ZodValidationPipe, CuidPipe } from '../../../common/pipes';
import { RequestContext } from '../../../common/types/request-context';
import { CreateUserInput, GrantRoleScopeInput } from '@insurance-os/contracts';

@ApiTags('users')
@Controller('v1/users')
export class UsersController {
  constructor(private readonly identity: IdentityService) {}

  @Get()
  @RequirePermission('identity:manage_users')
  list(@Ctx() ctx: RequestContext) {
    return this.identity.listUsersInFacility(ctx);
  }

  @Get('roles')
  @RequirePermission('identity:manage_users')
  roles() {
    return this.identity.listRoles();
  }

  @Post()
  @RequirePermission('identity:manage_users')
  create(
    @Body(new ZodValidationPipe(CreateUserInput)) dto: CreateUserInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.identity.createUserWithScope(ctx, dto);
  }

  @Post(':userId/role-scopes')
  @RequirePermission('identity:manage_users')
  grant(
    @Param('userId', CuidPipe) userId: string,
    @Body(new ZodValidationPipe(GrantRoleScopeInput)) dto: GrantRoleScopeInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.identity.grantRoleScope(ctx, userId, dto.roleId);
  }

  @Delete('role-scopes/:scopeId')
  @RequirePermission('identity:manage_users')
  revoke(@Param('scopeId', CuidPipe) scopeId: string, @Ctx() ctx: RequestContext) {
    return this.identity.revokeRoleScope(ctx, scopeId);
  }
}
