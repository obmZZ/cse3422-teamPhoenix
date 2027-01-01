import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { asyncHandler, ApiError } from '../lib/errors.js';
import { parseQuery } from '../lib/validate.js';
import {
  getAcademicStructure,
  getSubjectBySlug,
  listDepartments,
  listSessions,
  listSubjects,
} from '../services/academic.js';

export const academicRouter = Router();

const subjectQuery = z.object({
  q: z.string().trim().max(120).default(''),
  department: z.string().trim().max(120).default(''),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

academicRouter.get(
  '/academic/structure',
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    res.json(await getAcademicStructure(db));
  }),
);

academicRouter.get(
  '/departments',
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    res.json({ departments: await listDepartments(db) });
  }),
);

academicRouter.get(
  '/sessions',
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    res.json({ sessions: await listSessions(db) });
  }),
);

academicRouter.get(
  '/subjects',
  asyncHandler(async (req, res) => {
    const query = parseQuery(subjectQuery, req.query);
    const db = await getDb();
    res.json({ subjects: await listSubjects(db, query) });
  }),
);

academicRouter.get(
  '/subjects/:slug',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const subject = await getSubjectBySlug(db, req.params.slug!);
    if (!subject) throw ApiError.notFound('That subject could not be found.');
    res.json({ subject });
  }),
);
