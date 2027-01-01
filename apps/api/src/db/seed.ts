import bcrypt from 'bcryptjs';
import type { Db } from './index.js';
import { createSeedImage } from './seedImages.js';
import { newId, slugify } from '../lib/ids.js';
import { syncPostTags } from '../services/postMutations.js';

interface SeedOptions {
  seedPassword: string;
  ifEmpty?: boolean;
}

type SeedRole = 'student' | 'faculty' | 'moderator' | 'admin';
type SeedAccountStatus =
  | 'pending_email_verification'
  | 'pending_student_id_review'
  | 'active'
  | 'rejected'
  | 'suspended';
type SeedPostType = 'question' | 'discussion' | 'knowledge' | 'image';

interface PersonSeed {
  key: string;
  name: string;
  handle: string;
  email: string;
  studentId: string;
  role: SeedRole;
  accountStatus: SeedAccountStatus;
  departmentKey: string;
  sessionKey: string;
  bio: string;
  facultyStatus: 'none' | 'approved';
}

interface SubjectSeed {
  key: string;
  code: string;
  name: string;
  departmentKey: string;
  description: string;
}

interface PostSeed {
  key: string;
  author: string;
  subject: string;
  type: SeedPostType;
  title: string;
  body: string;
  tags: string[];
  images: string[];
  hoursAgo: number;
}

interface AnswerSeed {
  key: string;
  post: string;
  author: string;
  body: string;
  hoursAgo: number;
  accepted?: boolean;
  facultyVerify?: string;
}

interface CommentSeed {
  key: string;
  post: string;
  author: string;
  body: string;
  hoursAgo: number;
}

interface EvaluationSeed {
  answer: string;
  evaluator: string;
  verdict: 'correct' | 'incorrect';
  explanation?: string;
}

const peopleSeed: PersonSeed[] = [
  {
    key: 'admin',
    name: 'Ayesha Karim',
    handle: 'ayesha',
    email: 'admin@uiu.ac.bd',
    studentId: 'DEMO-STAFF-01',
    role: 'admin',
    accountStatus: 'active',
    departmentKey: 'cse',
    sessionKey: 'fall-2026',
    bio: 'Qonnect community administrator. Here to keep the academic commons useful and kind.',
    facultyStatus: 'none',
  },
  {
    key: 'moderator',
    name: 'Rafid Hasan',
    handle: 'rafid',
    email: 'moderator@uiu.ac.bd',
    studentId: 'DEMO-STAFF-02',
    role: 'moderator',
    accountStatus: 'active',
    departmentKey: 'cse',
    sessionKey: 'fall-2026',
    bio: 'Moderator, fourth-year CSE student, and reluctant debugging enthusiast.',
    facultyStatus: 'none',
  },
  {
    key: 'faculty',
    name: 'Dr. Farhana Rahman',
    handle: 'farhana',
    email: 'faculty@uiu.ac.bd',
    studentId: 'DEMO-STAFF-03',
    role: 'faculty',
    accountStatus: 'active',
    departmentKey: 'cse',
    sessionKey: 'fall-2026',
    bio: 'Faculty in computer science. Interested in algorithms, networks, and clearer explanations.',
    facultyStatus: 'approved',
  },
  {
    key: 'nusrat',
    name: 'Nusrat Jahan',
    handle: 'nusrat',
    email: 'nusrat@uiu.ac.bd',
    studentId: 'DEMO-24001',
    role: 'student',
    accountStatus: 'active',
    departmentKey: 'cse',
    sessionKey: 'fall-2026',
    bio: 'CSE student. Learning in public, one diagram at a time.',
    facultyStatus: 'none',
  },
  {
    key: 'arif',
    name: 'Arif Chowdhury',
    handle: 'arif',
    email: 'arif@uiu.ac.bd',
    studentId: 'DEMO-24002',
    role: 'student',
    accountStatus: 'active',
    departmentKey: 'cse',
    sessionKey: 'fall-2026',
    bio: 'Algorithms, databases, and too many unfinished side projects.',
    facultyStatus: 'none',
  },
  {
    key: 'tanvir',
    name: 'Tanvir Ahmed',
    handle: 'tanvir',
    email: 'tanvir@uiu.ac.bd',
    studentId: 'DEMO-24003',
    role: 'student',
    accountStatus: 'active',
    departmentKey: 'cse',
    sessionKey: 'fall-2026',
    bio: 'Networks and systems. I take notes so future me suffers less.',
    facultyStatus: 'none',
  },
  {
    key: 'raiyan',
    name: 'Raiyan Kabir',
    handle: 'raiyan',
    email: 'raiyan@uiu.ac.bd',
    studentId: 'DEMO-24004',
    role: 'student',
    accountStatus: 'active',
    departmentKey: 'cse',
    sessionKey: 'fall-2026',
    bio: 'CSE student, visual learner, and serial whiteboard photographer.',
    facultyStatus: 'none',
  },
  {
    key: 'mim',
    name: 'Mim Akter',
    handle: 'mim',
    email: 'mim@uiu.ac.bd',
    studentId: 'DEMO-24005',
    role: 'student',
    accountStatus: 'active',
    departmentKey: 'eee',
    sessionKey: 'fall-2026',
    bio: 'EEE student. Circuits make sense when someone draws the current path.',
    facultyStatus: 'none',
  },
  {
    key: 'sadia',
    name: 'Sadia Islam',
    handle: 'sadia',
    email: 'sadia@uiu.ac.bd',
    studentId: 'DEMO-24006',
    role: 'student',
    accountStatus: 'active',
    departmentKey: 'bba',
    sessionKey: 'fall-2026',
    bio: 'Business student interested in how teams actually get work done.',
    facultyStatus: 'none',
  },
  {
    key: 'tasnim',
    name: 'Tasnim Noor',
    handle: 'tasnim',
    email: 'pending@uiu.ac.bd',
    studentId: 'DEMO-24009',
    role: 'student',
    accountStatus: 'pending_student_id_review',
    departmentKey: 'cse',
    sessionKey: 'fall-2026',
    bio: 'Waiting for student ID review.',
    facultyStatus: 'none',
  },
];

const departments = [
  {
    key: 'cse',
    name: 'Computer Science & Engineering',
    code: 'CSE',
    description:
      'Programming, algorithms, systems, networks, and the craft of building reliable software.',
  },
  {
    key: 'eee',
    name: 'Electrical & Electronic Engineering',
    code: 'EEE',
    description: 'Circuits, electronics, signals, and the physical systems behind modern devices.',
  },
  {
    key: 'bba',
    name: 'Business Administration',
    code: 'BBA',
    description: 'Management, marketing, strategy, and the human side of organisations.',
  },
];

const sessions = [
  { key: 'fall-2026', name: 'Fall 2026', term: 'Fall', year: 2026, current: true },
  { key: 'summer-2026', name: 'Summer 2026', term: 'Summer', year: 2026, current: false },
  { key: 'spring-2026', name: 'Spring 2026', term: 'Spring', year: 2026, current: false },
];

const subjectsSeed: SubjectSeed[] = [
  {
    key: 'intro-programming',
    code: 'CSE 1110',
    name: 'Introduction to Programming',
    departmentKey: 'cse',
    description:
      'The first steps in computational thinking: control flow, functions, recursion, and clean debugging habits.',
  },
  {
    key: 'data-structures',
    code: 'CSE 2214',
    name: 'Data Structures & Algorithms',
    departmentKey: 'cse',
    description:
      'Lists, trees, graphs, searching, sorting, and the trade-offs that make an implementation appropriate.',
  },
  {
    key: 'databases',
    code: 'CSE 3231',
    name: 'Database Management Systems',
    departmentKey: 'cse',
    description:
      'Relational modelling, SQL, normalisation, transactions, indexes, and dependable data design.',
  },
  {
    key: 'networks',
    code: 'CSE 3411',
    name: 'Computer Networks',
    departmentKey: 'cse',
    description:
      'Layered communication, IP, transport protocols, packet switching, and how the internet actually moves data.',
  },
  {
    key: 'algorithms',
    code: 'CSE 4214',
    name: 'Design & Analysis of Algorithms',
    departmentKey: 'cse',
    description:
      'Algorithmic paradigms, correctness arguments, complexity analysis, and choosing the right tool under constraints.',
  },
  {
    key: 'calculus',
    code: 'MAT 1201',
    name: 'Differential Calculus & Geometry',
    departmentKey: 'cse',
    description:
      'Limits, derivatives, integrals, and the geometry that turns symbolic manipulation into intuition.',
  },
  {
    key: 'circuits',
    code: 'EEE 2113',
    name: 'Electrical Circuits',
    departmentKey: 'eee',
    description:
      'Kirchhoff’s laws, network theorems, transient analysis, and the practical art of reading a circuit diagram.',
  },
  {
    key: 'management',
    code: 'BBA 2101',
    name: 'Principles of Management',
    departmentKey: 'bba',
    description:
      'Planning, organising, leading, and controlling work in teams and organisations.',
  },
];

const postsSeed: PostSeed[] = [
  {
    key: 'cycle',
    author: 'nusrat',
    subject: 'data-structures',
    type: 'question',
    title: 'How do I detect a cycle in a directed graph without confusing it with a cross edge?',
    body: `During today's lab our DFS visited every node and then found an edge back to a node that had already been seen. I assumed that proved a cycle, but our TA said a directed graph can include cross edges and still be acyclic.

I drew the graph we were tracing:

    0 → 1 → 3
    ↓       ↑
    2 ──────┘

My current check is roughly:

    if node in visited:
        return True
    visited.add(node)
    for next in graph[node]:
        ...

That reports a cycle for graphs that are not actually cyclic. What exactly should I track so the check is a proof rather than a guess?`,
    tags: ['graphs', 'dfs', 'cycle-detection'],
    images: [],
    hoursAgo: 2,
  },
  {
    key: 'fib',
    author: 'arif',
    subject: 'intro-programming',
    type: 'question',
    title: 'Why does recursive Fibonacci collapse at n = 40?',
    body: `My function is simple and it works for small inputs. Around n = 40 it feels like the program has frozen, even though the recurrence looks tiny.

    def fib(n):
        if n < 2:
            return n
        return fib(n - 1) + fib(n - 2)

I understand that the result grows quickly, but the number itself is not huge. Why is the running time the problem? And how would I explain the fix in an exam without just saying "use memoisation"?`,
    tags: ['recursion', 'complexity', 'python'],
    images: [],
    hoursAgo: 26,
  },
  {
    key: 'normalization',
    author: 'tanvir',
    subject: 'databases',
    type: 'knowledge',
    title: 'Normalisation to 3NF: the checklist I use before drawing any ERD',
    body: `I keep losing marks on 3NF not because I cannot recite the definition, but because I stop checking too early. This is the short loop I now use before I commit to an ERD.

1. **Name the candidate keys first.** If the key is unclear, every dependency test becomes guesswork.
2. **Check atomicity.** A repeating group such as phone numbers belongs in its own relation.
3. **Look for partial dependency.** When a composite key exists, no non-key attribute should depend on only one part of it.
4. **Look for transitive dependency.** A non-key attribute must not depend on another non-key attribute.
5. **Test with an update.** Ask what would have to change in a single row if a course title changed. If several rows must move together, the fact is in the wrong place.

The diagram attached is the worked version we did in class. Student, Course, and Enrollment look separate, but the dependency arrows are the real argument. The exam trick is not "draw more tables"; it is proving that each non-key fact has exactly one home.

A useful sentence for a viva: *"This relation is in 3NF because every non-key attribute depends on the key, the whole key, and nothing but the key."*`,
    tags: ['database', 'normalization', 'erd'],
    images: ['database-normalization'],
    hoursAgo: 50,
  },
  {
    key: 'thevenin',
    author: 'mim',
    subject: 'circuits',
    type: 'question',
    title: 'Thévenin equivalent: where does the dependent source go?',
    body: `I redrew the independent-source part of our tutorial circuit so I could follow the voltage divider. The actual question has a current-controlled voltage source in series with the 4 Ω resistor; I left it out because I was not sure whether to draw it inside the dashed box.

My current method is:

- open the terminals A–B,
- replace voltage sources with wires,
- calculate the equivalent resistance.

Does that still work when a dependent source is present? If not, what changes in the procedure, and how do I keep the signs straight?

The simple version gives 7.2 V from the divider. I do not want to memorise that number if the dependent source changes the answer.`,
    tags: ['circuits', 'thevenin', 'network-theorems'],
    images: ['thevenin-circuit'],
    hoursAgo: 70,
  },
  {
    key: 'avl',
    author: 'raiyan',
    subject: 'data-structures',
    type: 'image',
    title: 'AVL rotations from today’s class, redrawn cleanly',
    body: `Our instructor drew the left-left case between two board clears, so I copied my notes onto graph paper and added the balance factors. The important part for me is naming the case before touching any pointers. Corrections welcome — especially the sign convention in the margin.`,
    tags: ['avl', 'trees', 'notes'],
    images: ['avl-tree'],
    hoursAgo: 90,
  },
  {
    key: 'integration',
    author: 'nusrat',
    subject: 'calculus',
    type: 'image',
    title: 'A worked integration-by-parts page that does not skip the second pass',
    body: `This is the full page from my tutorial revision. I used to skip the second integration by parts and lose the sign, so I forced myself to write every substitution. The boxed answer factors the result; differentiating it is a good final check.`,
    tags: ['calculus', 'integration', 'worked-solution'],
    images: ['integration-parts'],
    hoursAgo: 110,
  },
  {
    key: 'tcp',
    author: 'tanvir',
    subject: 'networks',
    type: 'question',
    title: 'Why is the TCP handshake three messages instead of two?',
    body: `I can list SYN, SYN-ACK, ACK, but I cannot explain why the third message is necessary. Both sides know their own starting sequence number after two messages, so what does the final ACK prove that the first two do not?

The diagram I made is attached. I am trying to understand the state transition, not just memorise the packet names. A concrete failure case for a two-message handshake would help.`,
    tags: ['tcp', 'handshake', 'protocols'],
    images: ['tcp-handshake'],
    hoursAgo: 38,
  },
  {
    key: 'group-project',
    author: 'sadia',
    subject: 'management',
    type: 'discussion',
    title: 'How do you stop a group project from becoming a last-night sprint?',
    body: `Every trimester I watch the same pattern: a careful plan in week two, a quiet group chat in week five, then a frantic shared document at midnight before submission. The work gets done, but nobody learns much and the same two people carry the delivery.

I am curious what actually works in a UIU trimester. Smaller checkpoints? One owner per task? Public drafts? A short standing meeting that is genuinely optional?

What has helped your group avoid the last-night sprint without turning a student project into bureaucracy?`,
    tags: ['teamwork', 'trimester', 'study-habits'],
    images: [],
    hoursAgo: 130,
  },
  {
    key: 'reading-proofs',
    author: 'faculty',
    subject: 'algorithms',
    type: 'knowledge',
    title: 'Reading a proof: separate the claim, the construction, and the check',
    body: `Students often tell me a proof "looks right" but cannot say what each paragraph is doing. I recommend reading every proof with three questions in the margin.

**1. What is the claim?**
Write the claim in one sentence, independent of the author's notation. If you cannot restate it, the proof cannot help you.

**2. What is the construction?**
Most algorithm proofs introduce an object, a strategy, or an invariant. Mark the moment it appears. Ask which property of the input makes this construction possible.

**3. What is the check?**
The final paragraph is not decoration. It verifies that the constructed object satisfies the definition or that the algorithm never violates the invariant. Trace one small example through it.

For an induction proof, the check has two separate obligations: the base case and the step. For a greedy proof, look for exchange or stay-ahead arguments. For a correctness proof, look for a shortest counterexample. Naming the proof pattern reduces the feeling that the argument appeared from nowhere.

If an explanation feels circular, slow down at the word "clearly". That word often hides the one step the reader has not earned yet.`,
    tags: ['proofs', 'algorithms', 'study-method'],
    images: [],
    hoursAgo: 150,
  },
  {
    key: 'network-diagrams',
    author: 'faculty',
    subject: 'networks',
    type: 'image',
    title: 'Two diagrams I hand out before the networking midterm',
    body: `These are the two reference sheets we use in revision: one for encapsulation and one for subnetting. They are not a substitute for solving problems, but they give you a stable picture to return to when a question starts with "a packet arrives at a router".

Look at the layer diagram first, then try to mark where a MAC address, IP address, and port number live without looking. The subnet sheet is there for the arithmetic: find the block size, identify the network and broadcast addresses, then count the usable hosts.`,
    tags: ['networking', 'osi', 'subnetting'],
    images: ['osi-layers', 'subnetting'],
    hoursAgo: 170,
  },
  {
    key: 'revision-loop',
    author: 'arif',
    subject: 'intro-programming',
    type: 'knowledge',
    title: 'A five-step revision loop that fits a 12-week trimester',
    body: `I stopped treating revision as a separate event at the end of the trimester. This is the loop I use instead: it is small enough to repeat, and it gives me evidence of what I actually know.

1. **Reconstruct from memory, then check.** Close the notes and draw the idea. Open the notes only after the first attempt.
2. **Explain the edge case.** For every concept, name one input or condition that breaks a naive attempt.
3. **Rewrite one worked example.** Not copy it — rewrite the steps while explaining why each step is allowed.
4. **Make a five-question self-test.** Use questions that force a decision, not definitions you can recognise.
5. **Revisit after a gap.** Coming back the next day is more informative than rereading immediately.

The loop takes about forty minutes. I schedule it twice a week per subject and keep a one-page error log. The log matters more than the highlighter: it tells me where my explanation, not my memory, is weak.`,
    tags: ['revision', 'study-method', 'trimester'],
    images: [],
    hoursAgo: 190,
  },
  {
    key: 'bfs-dijkstra',
    author: 'raiyan',
    subject: 'algorithms',
    type: 'question',
    title: 'BFS or Dijkstra: what is the fastest way to choose in an exam?',
    body: `I know the definitions, but under time pressure I still pause when the question says "shortest path" and does not explicitly say whether the graph is weighted. What is the decision rule you use?

My current understanding is that BFS works for unweighted graphs and Dijkstra works with non-negative weights, but I am not sure how to justify the choice in two lines or what to do if zero-weight edges are allowed.`,
    tags: ['graphs', 'shortest-path', 'exam'],
    images: [],
    hoursAgo: 4,
  },
  {
    key: 'lab-habits',
    author: 'nusrat',
    subject: 'intro-programming',
    type: 'discussion',
    title: 'What is one small coding-lab habit that made you noticeably better?',
    body: `Not a productivity system or a new language — something small you started doing in labs that changed how you debug or read code.

For me it was writing down the expected output before running a program. It sounds obvious, but it stopped me from accepting a wrong answer simply because it looked plausible. What is yours?`,
    tags: ['coding', 'debugging', 'habits'],
    images: [],
    hoursAgo: 24,
  },
];

const answersSeed: AnswerSeed[] = [
  {
    key: 'cycle-answer',
    post: 'cycle',
    author: 'arif',
    body: `A global visited set cannot distinguish between "seen on a previous branch" and "still on the current recursion stack". That distinction is the whole proof.

Use three states:

- **white** — not discovered;
- **gray** — discovered and currently on the DFS stack;
- **black** — fully explored.

When you follow an edge to a **gray** node, you have found a back edge and therefore a directed cycle. An edge to a **black** node is a cross or forward edge; it is legal in a DAG and must not be reported as a cycle.

The invariant is: the gray set is exactly the current root-to-node path. If an edge returns to a node on that path, the path plus the edge forms a cycle. If it returns to a finished node, the earlier branch cannot be reached from here, so there is no cycle through the current path.

A useful exam sentence: *"A directed graph is cyclic iff a DFS traversal contains a back edge."* Your code should track the stack, not only the global history.`,
    hoursAgo: 1.3,
    accepted: true,
  },
  {
    key: 'cycle-wrong-answer',
    post: 'cycle',
    author: 'tanvir',
    body: `Just keep a global visited array. If DFS ever sees a node that is already in the array, that is a cycle. You do not need the extra colours.`,
    hoursAgo: 1.8,
  },
  {
    key: 'fib-answer',
    post: 'fib',
    author: 'nusrat',
    body: `The recurrence is small, but the recursion tree is not. Your function recomputes the same subproblems many times. At n = 40, the number of calls is related to the Fibonacci sequence itself, roughly exponential. That is why the program appears to freeze even though the final integer is still manageable.

You can show the behaviour with a basic recurrence: T(n) = T(n - 1) + T(n - 2) + O(1). Without memoisation, the same fib(k) is calculated again and again across different branches.

There are two standard fixes:

1. **Top-down memoisation.** Cache the result for each n before returning. Each subproblem is then solved once, so the running time becomes O(n).
2. **Bottom-up dynamic programming.** Keep the previous two values and iterate from 2 to n. This also runs in O(n) time and uses O(1) extra space.

For the exam, state the overlapping-subproblems property before naming the technique. "Use memoisation" is a tool; the reason it is valid is that the same state has the same answer and can be reused safely.`,
    hoursAgo: 24,
    accepted: true,
    facultyVerify: 'Straightforward and complete. I would also ask for the base cases explicitly in a written solution.',
  },
  {
    key: 'thevenin-answer',
    post: 'thevenin',
    author: 'raiyan',
    body: `You can treat the dependent source like the other sources when finding Rth. Switch it off and combine the resistors, then use the voltage divider for the open-circuit voltage. For this circuit the answer is 7.2 V, so the equivalent is 7.2 V in series with 2.4 Ω.`,
    hoursAgo: 60,
  },
  {
    key: 'tcp-answer',
    post: 'tcp',
    author: 'arif',
    body: `The third message is what synchronises the **server's** view of the connection.

With two messages:

1. Client sends SYN with its initial sequence number x.
2. Server sends SYN-ACK with its initial sequence number y and acknowledges x.

At that point the client knows both sequence spaces, but the server has not received any message proving that the client heard y. A delayed duplicate SYN from an earlier connection could also make the server reserve state for a connection the client never intended to open. The final ACK acknowledges y, so both directions are confirmed and both endpoints move to ESTABLISHED.

You can think about it as two independent acknowledgements:

- SYN-ACK acknowledges the client's sequence space.
- ACK acknowledges the server's sequence space.

A handshake needs both directions to be live. The third message is not ceremony; it is the missing acknowledgement.`,
    hoursAgo: 34,
    accepted: true,
    facultyVerify: 'Correct. The paragraph about stale duplicate SYNs is the part examiners usually want to see.',
  },
  {
    key: 'tcp-alt-answer',
    post: 'tcp',
    author: 'tanvir',
    body: `I find it easier to remember the sequence numbers: the client chooses x, the server chooses y and acknowledges x + 1, then the client acknowledges y + 1. After that both sides have a send sequence and an expected receive sequence. The third ACK is the client confirming the server's choice.`,
    hoursAgo: 30,
  },
];

const commentsSeed: CommentSeed[] = [
  {
    key: 'c1',
    post: 'cycle',
    author: 'mim',
    body: 'The white/gray/black framing finally made this click for me. I was treating “visited” as one thing when it needed two meanings.',
    hoursAgo: 1.1,
  },
  {
    key: 'c2',
    post: 'cycle',
    author: 'raiyan',
    body: 'Worth adding that recursive DFS can overflow on a long path. If the constraint is large, the iterative colouring version is safer.',
    hoursAgo: 0.8,
  },
  {
    key: 'c3',
    post: 'normalization',
    author: 'nusrat',
    body: 'The “what would have to move together?” test is so much more useful than reciting the definitions. Saving this for the CT.',
    hoursAgo: 40,
  },
  {
    key: 'c4',
    post: 'normalization',
    author: 'faculty',
    body: 'Good checklist. One small precision: “nothing but the key” is the 3NF shorthand; make sure you can still name a transitive dependency in an example.',
    hoursAgo: 38,
  },
  {
    key: 'c5',
    post: 'thevenin',
    author: 'sadia',
    body: 'The redraw is much clearer than the tutorial sheet. I had not noticed that the terminal labels were what made the voltage divider direction confusing.',
    hoursAgo: 54,
  },
  {
    key: 'c6',
    post: 'thevenin',
    author: 'raiyan',
    body: 'The exam never asks about dependent sources. Just memorise 7.2 V for this circuit and move on.',
    hoursAgo: 52,
  },
  {
    key: 'c7',
    post: 'thevenin',
    author: 'mim',
    body: 'I appreciate the shortcut, but I do need to understand what changes when the source is dependent. Our tutorial explicitly says we must show the method.',
    hoursAgo: 48,
  },
  {
    key: 'c8',
    post: 'avl',
    author: 'tanvir',
    body: 'The left-left label and the arrow direction are the two things I always mix up. This is going straight into my revision folder.',
    hoursAgo: 80,
  },
  {
    key: 'c9',
    post: 'integration',
    author: 'mim',
    body: 'The second pass is exactly where I lose the sign. Seeing it written out twice is more useful than a shorter “clean” solution.',
    hoursAgo: 96,
  },
  {
    key: 'c10',
    post: 'tcp',
    author: 'faculty',
    body: 'Try drawing the state machine beside the sequence diagram. The arrows are easier to remember when you can name the state each endpoint is in.',
    hoursAgo: 32,
  },
  {
    key: 'c11',
    post: 'tcp',
    author: 'mim',
    body: 'The stale duplicate SYN example is the first explanation that made the third message feel necessary rather than decorative.',
    hoursAgo: 29,
  },
  {
    key: 'c12',
    post: 'group-project',
    author: 'arif',
    body: 'Short, fixed check-ins on Sunday night helped our group. Everyone posts a finished piece, not a promise. It is harder to ghost a demo than a message.',
    hoursAgo: 120,
  },
  {
    key: 'c13',
    post: 'group-project',
    author: 'nusrat',
    body: 'We assign one “reviewer” per deliverable instead of reviewing everything at the end. It catches the mismatch before the final night.',
    hoursAgo: 116,
  },
  {
    key: 'c14',
    post: 'group-project',
    author: 'faculty',
    body: 'A useful exercise is to write the first version of the rubric yourself. If your group cannot explain how the work will be judged, the plan is not finished.',
    hoursAgo: 100,
  },
  {
    key: 'c15',
    post: 'reading-proofs',
    author: 'raiyan',
    body: '“The word clearly hides the step you have not earned” is going on my desk. I have lost marks assuming a transition was obvious.',
    hoursAgo: 130,
  },
  {
    key: 'c16',
    post: 'revision-loop',
    author: 'mim',
    body: 'Forty minutes twice a week sounds much more sustainable than the heroic all-night revision I keep attempting.',
    hoursAgo: 170,
  },
  {
    key: 'c17',
    post: 'lab-habits',
    author: 'arif',
    body: 'I write the edge cases first now. It forces me to think about the shape of the input before I get attached to an implementation.',
    hoursAgo: 20,
  },
  {
    key: 'c18',
    post: 'lab-habits',
    author: 'faculty',
    body: 'A short prediction before running the program is an excellent habit. It turns every execution into a small experiment rather than a slot machine.',
    hoursAgo: 18,
  },
];

const evaluationsSeed: EvaluationSeed[] = [
  { answer: 'cycle-answer', evaluator: 'nusrat', verdict: 'correct' },
  { answer: 'cycle-answer', evaluator: 'mim', verdict: 'correct' },
  { answer: 'cycle-answer', evaluator: 'sadia', verdict: 'correct' },
  {
    answer: 'cycle-wrong-answer',
    evaluator: 'nusrat',
    verdict: 'incorrect',
    explanation:
      'This does not distinguish a cross edge from a back edge. The global visited check reports cycles in a DAG, which is exactly the confusion in the question.',
  },
  { answer: 'fib-answer', evaluator: 'arif', verdict: 'correct' },
  { answer: 'fib-answer', evaluator: 'tanvir', verdict: 'correct' },
  { answer: 'tcp-answer', evaluator: 'tanvir', verdict: 'correct' },
  { answer: 'tcp-answer', evaluator: 'mim', verdict: 'correct' },
  { answer: 'tcp-answer', evaluator: 'sadia', verdict: 'correct' },
];

const upvoteTargets: Record<string, number> = {
  cycle: 7,
  fib: 5,
  normalization: 8,
  thevenin: 4,
  avl: 8,
  integration: 6,
  tcp: 8,
  'group-project': 5,
  'reading-proofs': 7,
  'network-diagrams': 8,
  'revision-loop': 6,
  'bfs-dijkstra': 2,
  'lab-habits': 4,
};

/**
 * Seed a rich but entirely fictional demo community. The function is
 * idempotent: if accounts already exist it exits without mutating anything.
 */
export async function seedDatabase(db: Db, options: SeedOptions): Promise<boolean> {
  const existing = await db.query<{ count: number }>('SELECT COUNT(*)::int AS count FROM users');
  if (Number(existing.rows[0]?.count ?? 0) > 0) {
    if (options.ifEmpty !== false) {
      console.info('Seed skipped: the database already has members.');
      return false;
    }
  }

  console.info('Seeding Qonnect demo community...');
  const now = Date.now();
  const ago = (hours: number) => new Date(now - hours * 60 * 60 * 1000).toISOString();
  const passwordHash = await bcrypt.hash(options.seedPassword, 12);
  const artworkSlugs = [
    'avl-tree',
    'database-normalization',
    'integration-parts',
    'thevenin-circuit',
    'tcp-handshake',
    'osi-layers',
    'subnetting',
  ] as const;
  const artworkPairs = await Promise.all(
    artworkSlugs.map(async (slug) => [slug, await createSeedImage(slug)] as const),
  );
  const artwork = Object.fromEntries(artworkPairs);

  const universityId = newId();
  const departmentIds = new Map<string, string>();
  const sessionIds = new Map<string, string>();
  const subjectIds = new Map<string, string>();
  const personIds = new Map<string, string>();
  const postIds = new Map<string, string>();
  const answerIds = new Map<string, string>();
  const commentIds = new Map<string, string>();

  await db.transaction(async (tx) => {
    await tx.query(
      `INSERT INTO universities (id, name, slug, allowed_email_domains, created_at)
       VALUES ($1, $2, 'uiu', $3, $4)`,
      [universityId, 'United International University', 'uiu.ac.bd', ago(24 * 400)],
    );

    for (const dept of departments) {
      const deptId = newId();
      departmentIds.set(dept.key, deptId);
      await tx.query(
        `INSERT INTO departments (id, university_id, name, code, slug, description, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          deptId,
          universityId,
          dept.name,
          dept.code,
          slugify(`${dept.code}-${dept.name}`),
          dept.description,
          ago(24 * 365),
        ],
      );
    }

    for (const session of sessions) {
      const sessionId = newId();
      sessionIds.set(session.key, sessionId);
      await tx.query(
        `INSERT INTO academic_sessions
           (id, university_id, name, term, year, is_current, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [sessionId, universityId, session.name, session.term, session.year, session.current, ago(24 * 200)],
      );
    }

    for (const subject of subjectsSeed) {
      const subjectId = newId();
      subjectIds.set(subject.key, subjectId);
      await tx.query(
        `INSERT INTO subjects (id, department_id, code, name, slug, description, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          subjectId,
          departmentIds.get(subject.departmentKey),
          subject.code,
          subject.name,
          slugify(`${subject.code}-${subject.name}`),
          subject.description,
          ago(24 * 300),
        ],
      );
    }

    for (const person of peopleSeed) {
      const personId = newId();
      personIds.set(person.key, personId);
      await tx.query(
        `INSERT INTO users (
           id, university_id, email, password_hash, display_name, handle, student_id,
           role, account_status, faculty_status, department_id, academic_session_id,
           bio, email_verified_at, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
        [
          personId,
          universityId,
          person.email,
          passwordHash,
          person.name,
          person.handle,
          person.studentId,
          person.role,
          person.accountStatus,
          person.facultyStatus,
          departmentIds.get(person.departmentKey),
          sessionIds.get(person.sessionKey),
          person.bio,
          person.accountStatus === 'pending_email_verification' ? null : ago(24 * 14),
          ago(24 * 30),
          ago(24 * 2),
        ],
      );
    }

    await tx.query(
      `INSERT INTO faculty_approvals (id, user_id, status, reviewed_by, note, created_at)
       VALUES ($1, $2, 'approved', $3, $4, $5)`,
      [
        newId(),
        personIds.get('faculty'),
        personIds.get('admin'),
        'Approved after departmental confirmation and a short teaching-profile review.',
        ago(24 * 20),
      ],
    );

    // Posts first, then media, then tags.
    for (const post of postsSeed) {
      const postId = newId();
      postIds.set(post.key, postId);
      const createdAt = ago(post.hoursAgo);
      await tx.query(
        `INSERT INTO posts (
           id, author_id, subject_id, academic_session_id, type, title, body,
           status, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'published', $8, $8)`,
        [
          postId,
          personIds.get(post.author),
          subjectIds.get(post.subject),
          sessionIds.get('fall-2026'),
          post.type,
          post.title,
          post.body,
          createdAt,
        ],
      );
      await syncPostTags(tx, postId, post.tags);
    }

    for (const post of postsSeed) {
      const postId = postIds.get(post.key)!;
      const authorId = personIds.get(post.author)!;
      for (const [index, slug] of post.images.entries()) {
        const image = artwork[slug];
        if (!image) continue;
        await tx.query(
          `INSERT INTO media (
             id, owner_id, post_id, storage_key, thumb_key, mime_type,
             width, height, size_bytes, alt_text, sort_order, created_at
           ) VALUES ($1, $2, $3, $4, $5, 'image/webp', $6, $7, $8, $9, $10, $11)`,
          [
            image.id,
            authorId,
            postId,
            image.storageKey,
            image.thumbKey,
            image.width,
            image.height,
            image.sizeBytes,
            image.altText,
            index,
            ago(post.hoursAgo - 0.1),
          ],
        );
      }
    }

    for (const answer of answersSeed) {
      const answerId = newId();
      answerIds.set(answer.key, answerId);
      const createdAt = ago(answer.hoursAgo);
      await tx.query(
        `INSERT INTO answers (
           id, post_id, author_id, body, status, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, 'published', $5, $5)`,
        [answerId, postIds.get(answer.post), personIds.get(answer.author), answer.body, createdAt],
      );

      if (answer.facultyVerify) {
        await tx.query(
          `UPDATE answers SET
             is_faculty_verified = TRUE,
             faculty_verified_by = $1,
             faculty_verified_at = $2,
             faculty_verification_note = $3
           WHERE id = $4`,
          [personIds.get('faculty'), ago(answer.hoursAgo - 2), answer.facultyVerify, answerId],
        );
      }
    }

    for (const answer of answersSeed.filter((item) => item.accepted)) {
      await tx.query('UPDATE posts SET accepted_answer_id = $1 WHERE id = $2', [
        answerIds.get(answer.key),
        postIds.get(answer.post),
      ]);
    }

    for (const evaluation of evaluationsSeed) {
      await tx.query(
        `INSERT INTO answer_evaluations
           (id, answer_id, evaluator_id, verdict, explanation, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $6)`,
        [
          newId(),
          answerIds.get(evaluation.answer),
          personIds.get(evaluation.evaluator),
          evaluation.verdict,
          evaluation.explanation ?? null,
          ago(8),
        ],
      );
    }

    for (const comment of commentsSeed) {
      const commentId = newId();
      commentIds.set(comment.key, commentId);
      await tx.query(
        `INSERT INTO comments (id, post_id, author_id, body, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, 'published', $5, $5)`,
        [
          commentId,
          postIds.get(comment.post),
          personIds.get(comment.author),
          comment.body,
          ago(comment.hoursAgo),
        ],
      );
    }

    // Deterministic, non-self upvotes make the two feed sorts visibly different.
    const voterKeys = ['faculty', 'nusrat', 'arif', 'tanvir', 'raiyan', 'mim', 'sadia', 'moderator'];
    for (const [index, post] of postsSeed.entries()) {
      const desired = upvoteTargets[post.key] ?? 0;
      const candidates = voterKeys
        .filter((key) => key !== post.author)
        .slice(0, Math.min(desired, voterKeys.length - 1));
      for (const voterKey of candidates) {
        await tx.query(
          `INSERT INTO post_upvotes (post_id, user_id, created_at)
           VALUES ($1, $2, $3)
           ON CONFLICT (post_id, user_id) DO NOTHING`,
          [
            postIds.get(post.key),
            personIds.get(voterKey),
            ago(Math.max(0.1, post.hoursAgo - index * 0.3)),
          ],
        );
      }
    }

    // Two explicitly fictional moderation examples demonstrate the review queue.
    await tx.query(
      `INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details, created_at)
       VALUES ($1, $2, 'answer', $3, 'misleading', $4, $5)`,
      [
        newId(),
        personIds.get('mim'),
        answerIds.get('thevenin-answer'),
        'This answer treats dependent-source removal as automatic and then encourages memorising one numerical result. It could mislead students preparing for the same question.',
        ago(44),
      ],
    );
    await tx.query(
      `INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details, created_at)
       VALUES ($1, $2, 'comment', $3, 'misleading', $4, $5)`,
      [
        newId(),
        personIds.get('sadia'),
        commentIds.get('c6'),
        'Encourages memorising a number instead of the method on a question that explicitly asks about dependent sources.',
        ago(40),
      ],
    );

    const notificationSeed = [
      {
        user: 'nusrat',
        actor: 'arif',
        type: 'answer',
        message: 'Arif Chowdhury answered your question about detecting cycles in a directed graph.',
        post: 'cycle',
        hoursAgo: 1.3,
      },
      {
        user: 'nusrat',
        actor: 'faculty',
        type: 'faculty_verified',
        message: 'Dr. Farhana Rahman faculty-verified your answer on recursive Fibonacci.',
        post: 'fib',
        hoursAgo: 22,
      },
      {
        user: 'nusrat',
        actor: 'mim',
        type: 'upvote',
        message: 'Mim Akter upvoted your worked integration page.',
        post: 'integration',
        hoursAgo: 90,
      },
      {
        user: 'arif',
        actor: 'nusrat',
        type: 'answer',
        message: 'Nusrat Jahan answered your question about recursive Fibonacci.',
        post: 'fib',
        hoursAgo: 24,
      },
      {
        user: 'arif',
        actor: 'tanvir',
        type: 'answer',
        message: 'Tanvir Ahmed answered your question about recursive Fibonacci.',
        post: 'fib',
        hoursAgo: 22,
      },
      {
        user: 'faculty',
        actor: 'tanvir',
        type: 'upvote',
        message: 'Tanvir Ahmed upvoted your note on reading proofs.',
        post: 'reading-proofs',
        hoursAgo: 140,
      },
      {
        user: 'admin',
        actor: 'tasnim',
        type: 'verification',
        message: 'Tasnim Noor confirmed a UIU email and is awaiting student ID review.',
        post: null,
        hoursAgo: 3,
      },
      {
        user: 'tanvir',
        actor: 'faculty',
        type: 'faculty_verified',
        message: 'Dr. Farhana Rahman faculty-verified Arif’s answer to your TCP handshake question.',
        post: 'tcp',
        hoursAgo: 26,
      },
    ] as const;

    for (const item of notificationSeed) {
      await tx.query(
        `INSERT INTO notifications (id, user_id, actor_id, type, message, post_id, is_read, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, FALSE, $7)`,
        [
          newId(),
          personIds.get(item.user),
          personIds.get(item.actor),
          item.type,
          item.message,
          item.post ? postIds.get(item.post) : null,
          ago(item.hoursAgo),
        ],
      );
    }

    await tx.query(
      `INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id, metadata, created_at)
       VALUES ($1, $2, $3, 'academic_session', $4, $5::jsonb, $6)`,
      [
        newId(),
        personIds.get('admin'),
        'academic.seed_demo_structure',
        sessionIds.get('fall-2026'),
        JSON.stringify({ university: 'UIU', session: 'Fall 2026', mode: 'demo' }),
        ago(200),
      ],
    );
  });

  console.info('Seed complete. Demo accounts share the configured seed password.');
  return true;
}
