import { Module } from '@nestjs/common';
import { AuthController } from './api/auth.controller';
import { UsersController } from './api/users.controller';
import { AuthService } from './application/auth.service';
import { IdentityService } from './application/identity.service';
import { IdentityRepository } from './infrastructure/identity.repository';

@Module({
  controllers: [AuthController, UsersController],
  providers: [AuthService, IdentityService, IdentityRepository],
  exports: [AuthService, IdentityService],
})
export class IdentityModule {}
