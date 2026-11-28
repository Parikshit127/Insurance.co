import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR, APP_FILTER } from '@nestjs/core';
import { configuration } from './config/configuration';

// Platform infrastructure modules
import { PostgresModule } from './infrastructure/postgres';
import { RedisModule } from './infrastructure/redis';
import { QueueModule } from './infrastructure/queue';
import { StorageModule } from './infrastructure/storage';
import { TelemetryModule } from './infrastructure/telemetry';

// Cross-cutting pipeline
import { AuthGuard, PermissionGuard, FacilityScopeGuard } from './common/guards';
import { RequestContextInterceptor, ReadAuditInterceptor, IdempotencyInterceptor } from './common/interceptors';
import { DomainExceptionFilter, PrismaExceptionFilter } from './common/filters';

// 20 Domain modules
import { CasesModule } from './modules/cases/cases.module';
import { EligibilityModule } from './modules/eligibility/eligibility.module';
import { PreauthModule } from './modules/preauth/preauth.module';
import { EnhancementModule } from './modules/enhancement/enhancement.module';
import { DischargeModule } from './modules/discharge/discharge.module';
import { ClaimsModule } from './modules/claims/claims.module';
import { QueriesModule } from './modules/queries/queries.module';
import { DenialsModule } from './modules/denials/denials.module';
import { AppealsModule } from './modules/appeals/appeals.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { ReconciliationModule } from './modules/reconciliation/reconciliation.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { WorkflowModule } from './modules/workflow/workflow.module';
import { SlaModule } from './modules/sla/sla.module';
import { RulesModule } from './modules/rules/rules.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { IdentityModule } from './modules/identity/identity.module';
import { ConsentModule } from './modules/consent/consent.module';
import { AuditModule } from './modules/audit/audit.module';
import { IntegrationsModule } from './modules/integrations/integrations.module';
import { PatientsModule } from './modules/patients/patients.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    // Platform
    PostgresModule,
    RedisModule,
    QueueModule,
    StorageModule,
    TelemetryModule,
    // 20 Domain modules
    CasesModule,
    EligibilityModule,
    PreauthModule,
    EnhancementModule,
    DischargeModule,
    ClaimsModule,
    QueriesModule,
    DenialsModule,
    AppealsModule,
    PaymentsModule,
    ReconciliationModule,
    DocumentsModule,
    WorkflowModule,
    SlaModule,
    RulesModule,
    NotificationsModule,
    IdentityModule,
    ConsentModule,
    AuditModule,
    IntegrationsModule,
    PatientsModule,
  ],
  providers: [
    // Cross-cutting guards, interceptors, filters per §3.5
    { provide: APP_INTERCEPTOR, useClass: RequestContextInterceptor },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
    { provide: APP_GUARD, useClass: FacilityScopeGuard },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
    { provide: APP_INTERCEPTOR, useClass: ReadAuditInterceptor },
    { provide: APP_FILTER, useClass: DomainExceptionFilter },
    { provide: APP_FILTER, useClass: PrismaExceptionFilter },
  ],
})
export class AppModule {}
