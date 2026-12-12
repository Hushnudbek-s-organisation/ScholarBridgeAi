import { sql } from "drizzle-orm";
import { db } from "@/db";
import { authenticate, requireAdmin } from "@/lib/auth";
import { privateNoStoreJson as json } from "@/lib/apiResponse";
import { readJsonBody, positiveInt } from "@/lib/request";
import { checkRateLimit, LIMITS, rateLimitedResponse } from "@/lib/rate-limit";
import { markPaper, parsePaper, publicQuestions, type MockPaper } from "@/lib/practiceExams";

export const dynamic = "force-dynamic";
const invalid = () => json({ error: "Invalid practice test" }, { status: 400 });
const unavailable = () => json({ error: "Practice tests unavailable" }, { status: 503 });
const missing = () => json({ error: "Test unavailable" }, { status: 404 });

async function published(id: number) {
  const { rows } = await db.execute<MockPaper>(sql`
    select title, exam, questions from public.practice_exams where id = ${id} and published`);
  return rows[0];
}

export async function GET(req: Request) {
  try {
    const params = new URL(req.url).searchParams;
    const admin = params.get("admin") === "1";
    const auth = admin ? await requireAdmin(req) : await authenticate(req);
    if (!auth.ok) return json({ error: auth.error, code: auth.code }, { status: auth.status });
    const profileId = auth.session.profile.id;
    if(admin&&params.has("preview")){
      const id=positiveInt(params.get("preview"));if(!id)return invalid();
      const row=(await db.execute<{questions:MockPaper["questions"]}>(sql`select questions from public.practice_exams where id=${id}`)).rows[0];
      return row?json({questions:publicQuestions(row.questions)}):missing();
    }
    if(admin&&params.get("bank")==="1"){
      const {rows}=await db.execute<{exam:string;questions:MockPaper["questions"]}>(sql`select exam, questions from public.practice_exams where lower(exam)=lower(${(params.get("exam")||"").slice(0,48)}) order by id desc limit 25`);
      const bank=new Map<string,MockPaper["questions"][number]>();
      for(const row of rows)for(const q of row.questions)if(!bank.has(q.prompt))bank.set(q.prompt,q);
      return json({questions:[...bank.values()].slice(0,600)});
    }
    if(params.has("duels")){
      const {rows}=await db.execute(sql`select d.token,e.title,a.correct,a.total,b.correct as peer from public.study_challenges d
      join public.practice_exam_results a on a.id=d.host_result join public.practice_exams e on e.id=a.exam_id left join public.practice_exam_results b on b.id=d.guest_result
      where (a.profile_id=${profileId} or b.profile_id=${profileId}) and d.expires>now() order by d.expires desc limit 20`);
      return json({duels:rows});
    }
    if (params.has("review")) {
      const id = positiveInt(params.get("review"));
      if (!id || admin) return invalid();
      const {rows} = await db.execute<{ questions:MockPaper["questions"]; answers:number[] }>(sql`
        select e.questions, r.review->'answers' as answers from public.practice_exam_results r
        join public.practice_exams e on e.id=r.exam_id
        where r.profile_id=${profileId} and r.id=${id} and r.review is not null`);
      const review=rows[0];
      if(!review) return missing();
      const items=review.questions.map((q,i)=>({...q,answer:review.answers[i]}));
      if(params.get("drill")==="1"&&params.get("memory")==="1"){
        // A personal drill can reuse questions from the student's own graded papers only.
        const topics=new Set(items.filter(q=>q.answer!==q.correct).map(q=>q.topic));
        const signatures=new Set(items.map(q=>q.prompt));
        const other=await db.execute<{questions:MockPaper["questions"];answers:number[]}>(sql`
          select e.questions, r.review->'answers' as answers
          from public.practice_exam_results r join public.practice_exams e on e.id=r.exam_id
          where r.profile_id=${profileId} and r.review is not null
          and e.exam=(select exam from public.practice_exams where id=(select exam_id from public.practice_exam_results where id=${id} and profile_id=${profileId}))
          and r.id<>${id} order by r.id desc limit 8`);
        for(const row of other.rows)row.questions.forEach((q,i)=>{
          if((!topics.size||topics.has(q.topic))&&!signatures.has(q.prompt)&&items.length<180){
            items.push({...q,answer:row.answers[i]});signatures.add(q.prompt)
          }
        });
      }
      return json({items});
    }
    if (params.has("id")) {
      const id = positiveInt(params.get("id"));
      if (!id) return invalid();
      const paper = await published(id);
      if (!paper) return missing();
      return json({ questions: publicQuestions(paper.questions) });
    }
    // One bounded, consistent read. Admin lists never include student results.
    const papers = params.has("history") ? sql`'[]'::json` : sql`(
      select coalesce(json_agg(p order by p.id desc), '[]'::json)
      from (select id, title, exam, published, jsonb_array_length(questions) as count
            from public.practice_exams where published or ${admin}) p)`;
    const results = admin ? sql`'[]'::json` : sql`(
      select coalesce(json_agg(h order by h.id desc), '[]'::json)
      from (select r.id, r.exam_id as "examId", e.exam, e.title, r.correct, r.total, r.missed, r.review->'skills' as skills,
                   r.completed_at as date from public.practice_exam_results r
            join public.practice_exams e on e.id=r.exam_id
            where r.profile_id=${profileId} order by r.id desc limit 100) h)`;
    const {rows} = await db.execute(sql`select ${papers} as papers, ${results} as results`);
    return json({ ...rows[0], profileId });
  } catch { return unavailable(); }
}

export async function POST(req: Request) {
  try {
    const parsed = await readJsonBody<Partial<MockPaper> & { action?: string; id?: number; attempt?: string; answers?: unknown; timed?:boolean;token?:string; published?: boolean }>(req, 512 * 1024);
    if (!parsed.ok) return json({ error: parsed.error }, { status: parsed.status });
    const body = parsed.body;
    if (!body || typeof body !== "object") return invalid();
    const admin = body.action === "publish" || body.action === "create";
    const auth = admin ? await requireAdmin(req) : await authenticate(req);
    if (!auth.ok) return json({ error: auth.error, code: auth.code }, { status: auth.status });
    const profileId = auth.session.profile.id;
    const limit = checkRateLimit(`practice:${profileId}`, LIMITS.userWrite);
    if (!limit.ok) return rateLimitedResponse(limit.retryAfterSec);
    if(body.action==="invite"||body.action==="accept"){
      const own=positiveInt(body.id);if(!own)return invalid();
      if(body.action==="invite"){
        const {rows}=await db.execute(sql`insert into public.study_challenges(host_result)
          select r.id from public.practice_exam_results r join public.practice_exams e on e.id=r.exam_id
          where r.profile_id=${profileId} and r.id=${own} and e.published returning token`);
        return rows[0]?json(rows[0]):missing();
      }
      if(typeof body.token!=="string"||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(body.token))return invalid();
      const {rows}=await db.execute(sql`update public.study_challenges d set guest_result=b.id
        from public.practice_exam_results a,public.practice_exam_results b
        where a.id=d.host_result and b.id=${own} and a.profile_id<>${profileId} and b.profile_id=${profileId} and a.exam_id=b.exam_id
        and d.token=${body.token}::uuid and d.guest_result is null and d.expires>now() returning d.token`);
      return rows[0]?json(rows[0]):missing();
    }
    if (body.action === "create") {
      const paper = parsePaper(body);
      if (!paper) return invalid();
      const { rows } = await db.execute(sql`insert into public.practice_exams(exam,title,questions)
        values(${paper.exam}, ${paper.title}, ${JSON.stringify(paper.questions)}::jsonb) returning id`);
      return json(rows[0], { status: 201 });
    }
    const id = positiveInt(body.id);
    if (!id) return invalid();
    if (body.action === "publish") {
      if (typeof body.published !== "boolean") return invalid();
      const { rows } = await db.execute(sql`update public.practice_exams set published=${body.published}
        where id=${id} returning id, published`);
      return rows.length ? json(rows[0]) : missing();
    }
    if (body.action !== "submit" || typeof body.attempt !== "string" ||
        !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(body.attempt)) return invalid();
    const paper = await published(id);
    if (!paper) return missing();
    const score = markPaper(paper.questions, body.answers, body.timed === true);
    if (!score) return invalid();
    // Never accept client scores, profile ids or official test fields.
    const summary = sql`id, exam_id as "examId", correct, total, missed, review->'skills' as skills, completed_at as date`;
    const result = await db.execute(sql`
      insert into public.practice_exam_results(exam_id,profile_id,attempt,correct,total,missed,review)
      select id,${profileId},${body.attempt}::uuid,${score.correct},${score.total},${JSON.stringify(score.missed)}::jsonb,${JSON.stringify(score.review)}::jsonb
      from public.practice_exams where id=${id} and published
      on conflict(profile_id,attempt) do nothing returning ${summary}`);
    const persisted = result.rows[0] ?? (await db.execute(sql`select ${summary} from public.practice_exam_results
      where profile_id=${profileId} and exam_id=${id} and attempt=${body.attempt}::uuid`)).rows[0];
    if (!persisted) return missing();
    return json({ saved: true, result: { ...persisted, title: paper.title, exam: paper.exam } });
  } catch { return unavailable(); }
}
