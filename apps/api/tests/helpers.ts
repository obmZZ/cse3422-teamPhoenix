import { expect } from 'vitest';
import request, { type Response } from 'supertest';
import { createApp } from '../src/app.js';
import { closeDb, getDb } from '../src/db/index.js';

/**
 * Shared integration-test harness.
 *
 * Each run creates its own uniquely named members and academic records, then
 * removes them through ON DELETE CASCADE in `cleanupTestData`. Seed data is
 * treated as read-only so repeated runs stay deterministic.
 */
export const app = createApp();
export const TEST_PASSWORD = 'QonnectTest!24';

const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const emailPrefix = `test.${runId}`;
/** Prefix used by `cleanupTestData`; exported so extra suites clean up too. */
export const testEmailPrefix = emailPrefix;
let memberSequence = 0;

export type TestAgent = ReturnType<typeof request.agent>;

export interface TestMember {
  id: string;
  email: string;
  handle: string;
  displayName: string;
  studentId: string;
  password: string;
  agent: TestAgent;
}

export interface SeedContext {
  departmentId: string;
  departmentCode: string;
  sessionId: string;
  subjectId: string;
  alternativeSubjectId: string;
}

/** Fail fast with the server's actual error body for easier diagnosis. */
export function expectStatus(response: Response, status: number): void {
  expect(
    response.status,
    `Request returned ${response.status}: ${JSON.stringify(response.body)}`,
  ).toBe(status);
}

async function firstDepartmentId(): Promise<string> {
  const db = await getDb();
  const result = await db.query<{ id: string }>(
    'SELECT id FROM departments ORDER BY code ASC LIMIT 1',
  );
  const id = result.rows[0]?.id;
  if (!id) throw new Error('No departments found. Run `npm run migrate && npm run seed` first.');
  return id;
}

/** Stable academic ids from the seeded university structure. */
export async function seedContext(): Promise<SeedContext> {
  const db = await getDb();
  const result = await db.query<{
    department_id: string;
    department_code: string;
    session_id: string;
    subject_id: string;
    alternative_subject_id: string;
  }>(
    `SELECT
       d.id AS department_id,
       d.code AS department_code,
       s.id AS session_id,
       (SELECT id FROM subjects ORDER BY code ASC LIMIT 1) AS subject_id,
       (SELECT id FROM subjects ORDER BY code ASC OFFSET 1 LIMIT 1) AS alternative_subject_id
     FROM departments d
     JOIN academic_sessions s ON s.university_id = d.university_id
     WHERE s.is_current = TRUE
     ORDER BY d.code ASC
     LIMIT 1`,
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error('Seeded academic structure is missing. Run `npm run seed` first.');
  }
  return {
    departmentId: row.department_id,
    departmentCode: row.department_code,
    sessionId: row.session_id,
    subjectId: row.subject_id,
    alternativeSubjectId: row.alternative_subject_id,
  };
}

/**
 * Register through the real API without confirming email. Concurrency tests
 * need the raw token before either duplicate request can consume it.
 */
export interface PendingRegistration {
  email: string;
  studentId: string;
  displayName: string;
  token: string;
}

export async function registerPendingMember(): Promise<PendingRegistration> {
  memberSequence += 1;
  const email = `${emailPrefix}.${memberSequence}@uiu.ac.bd`;
  const studentId = `T${runId}${memberSequence}`.toUpperCase().slice(0, 20);
  const displayName = `Test Member ${memberSequence}`;
  const departmentId = await firstDepartmentId();

  const registration = await request(app).post('/api/v1/auth/register').send({
    displayName,
    email,
    studentId,
    password: TEST_PASSWORD,
    departmentId,
    acceptedGuidelines: true,
  });
  expectStatus(registration, 201);

  const devUrl = registration.body.devVerificationUrl as string | undefined;
  if (!devUrl) throw new Error('Dev verification URL is missing; exposeDevEmailLinks must be on.');
  const token = new URL(devUrl).searchParams.get('token');
  if (!token) throw new Error('Verification URL did not contain a token.');
  return { email, studentId, displayName, token };
}

/**
 * Register through the real API, confirm the emailed token, and optionally
 * activate the account directly. Direct activation keeps unrelated suites
 * focused; the admin review queue itself is exercised end to end in the admin
 * suite.
 */
export async function createMember(activate = true): Promise<TestMember> {
  const pending = await registerPendingMember();

  const agent = request.agent(app);
  const verification = await agent
    .post('/api/v1/auth/verify-email')
    .send({ token: pending.token });
  expectStatus(verification, 200);
  const user = verification.body.user as TestMember;

  if (activate) {
    const db = await getDb();
    await db.query(`UPDATE users SET account_status = 'active' WHERE id = $1`, [user.id]);
  }

  return {
    id: user.id,
    email: pending.email,
    handle: user.handle,
    displayName: pending.displayName,
    studentId: pending.studentId,
    password: TEST_PASSWORD,
    agent,
  };
}

/** Fresh login agent, independent of any session created during registration. */
export async function login(email: string, password: string): Promise<TestAgent> {
  const agent = request.agent(app);
  const response = await agent.post('/api/v1/auth/login').send({ email, password });
  expectStatus(response, 200);
  return agent;
}

export const DEMO_PASSWORD = 'QonnectDemo!24';
export const demoEmails = {
  admin: 'admin@uiu.ac.bd',
  moderator: 'moderator@uiu.ac.bd',
  faculty: 'faculty@uiu.ac.bd',
  student: 'nusrat@uiu.ac.bd',
  otherStudent: 'arif@uiu.ac.bd',
} as const;

export async function demoAgent(who: keyof typeof demoEmails): Promise<TestAgent> {
  return login(demoEmails[who], DEMO_PASSWORD);
}

/** Remove every member created by this run; related rows cascade. */
export async function cleanupTestData(): Promise<void> {
  const db = await getDb();
  await db.query('DELETE FROM users WHERE email LIKE $1', [`test.${runId}.%`]);
}

/** Close the shared pool so Vitest can exit cleanly. */
export async function closeTestDatabase(): Promise<void> {
  await closeDb();
}
