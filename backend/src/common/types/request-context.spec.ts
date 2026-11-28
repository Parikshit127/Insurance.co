import { actingIn, RequestContext } from './request-context';
import { ForbiddenError } from '../errors/domain.error';

function ctxWith(scopes: Record<string, { role: string; permissions: string[] }>, selected: string): RequestContext {
  const scopeByFacility = new Map(
    Object.entries(scopes).map(([id, s]) => [id, { role: s.role, permissions: new Set(s.permissions) }]),
  );
  return {
    userId: 'user_1',
    facilityId: selected,
    facilityIds: Object.keys(scopes),
    primaryRole: scopes[selected].role,
    permissions: new Set(scopes[selected].permissions),
    scopeByFacility,
    requestId: 'req',
    traceId: 'trace',
    sessionId: 'session',
    ip: '127.0.0.1',
  };
}

describe('actingIn', () => {
  const ops = ctxWith(
    {
      hospital_a: { role: 'OPS_EXECUTIVE', permissions: ['case:transition', 'document:upload'] },
      hospital_b: { role: 'OPS_EXECUTIVE', permissions: ['case:transition', 'document:upload'] },
    },
    'hospital_a',
  );

  it('re-scopes a write to the facility that owns the record', () => {
    const act = actingIn(ops, 'hospital_b', 'case:transition');
    expect(act.facilityId).toBe('hospital_b');
    expect(act.userId).toBe('user_1');
  });

  it('refuses a facility the user holds no scope in', () => {
    expect(() => actingIn(ops, 'hospital_c', 'case:transition')).toThrow(ForbiddenError);
    expect(() => actingIn(ops, 'hospital_c')).toThrow(/FACILITY_OUT_OF_SCOPE/);
  });

  it('does not carry a permission from one hospital into another', () => {
    const mixed = ctxWith(
      {
        hospital_a: { role: 'OPS_EXECUTIVE', permissions: ['case:transition'] },
        hospital_b: { role: 'HOSPITAL_COORDINATOR', permissions: ['document:upload'] },
      },
      'hospital_a',
    );
    expect(() => actingIn(mixed, 'hospital_b', 'case:transition')).toThrow(/PERMISSION_DENIED/);

    const act = actingIn(mixed, 'hospital_b', 'document:upload');
    expect(act.primaryRole).toBe('HOSPITAL_COORDINATOR');
    expect(act.permissions.has('case:transition')).toBe(false);
  });

  it('does not mutate the original context', () => {
    actingIn(ops, 'hospital_b', 'case:transition');
    expect(ops.facilityId).toBe('hospital_a');
  });
});
