import { ExecutionContext, INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ProxyAwareThrottlerGuard } from '../common/guards/proxy-aware-throttler.guard';
import { GamificationController } from './gamification.controller';
import { GamificationService } from './gamification.service';

// Limity odczytów grywalizacji (D-347): prawdziwy guard limitów z domyślnym 20/min jak w AppModule, serwis i sesja zastąpione.
describe('GamificationController - limity odczytów (D-347)', () => {
  let app: INestApplication;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 20 }])],
      controllers: [GamificationController],
      providers: [
        { provide: APP_GUARD, useClass: ProxyAwareThrottlerGuard },
        {
          provide: GamificationService,
          useValue: {
            getLeaderboard: jest.fn().mockResolvedValue({}),
            getDepartmentLeaderboard: jest.fn().mockResolvedValue({}),
            getLearningStreak: jest.fn().mockResolvedValue({}),
            listBadgesWithUnlockStatus: jest.fn().mockResolvedValue([]),
          },
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          context.switchToHttp().getRequest().user = { organizationId: 'org-1', userId: 'user-1' };
          return true;
        },
      })
      .compile();
    app = moduleRef.createNestApplication();
    await app.listen(0);
  });

  afterEach(async () => {
    await app.close();
  });

  const statusesOf = async (path: string, count: number) => {
    const statuses: number[] = [];
    for (let i = 0; i < count; i += 1) {
      statuses.push((await request(app.getHttpServer()).get(path)).status);
    }
    return statuses;
  };

  it.each(['/gamification/leaderboard', '/gamification/departments', '/gamification/streak'])('%s: 120 żądań na minutę z jednego adresu, 121. to 429', async (path) => {
    const statuses = await statusesOf(path, 121);
    expect(statuses.slice(0, 120).every((status) => status === 200)).toBe(true);
    expect(statuses[120]).toBe(429);
  });

  it('pozostałe trasy zostają na domyślnym limicie 20 na minutę', async () => {
    const statuses = await statusesOf('/gamification/badges', 21);
    expect(statuses.slice(0, 20).every((status) => status === 200)).toBe(true);
    expect(statuses[20]).toBe(429);
  });
});
