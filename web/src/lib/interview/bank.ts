/**
 * Interview question bank. Every question carries the key points a good
 * answer should cover; the grader checks which of them the candidate's answer
 * actually mentions. Terms are lowercase phrases separated by "|"; a point is
 * covered when any one of its phrases appears in the answer.
 */

export type Topic =
  | "javascript"
  | "react"
  | "nextjs"
  | "node"
  | "express"
  | "mongodb"
  | "typescript"
  | "redux"
  | "rest"
  | "auth"
  | "performance"
  | "css"
  | "git"
  | "forms"
  | "python"
  | "design"
  | "realtime"
  | "testing";

export type KeyPoint = { label: string; terms: string[] };
export type Pitfall = { terms: string[]; note: string };

export type Question = {
  id: string;
  topic: Topic | "intro" | "resume" | "behavioral";
  level: 1 | 2 | 3;
  text: string;
  points: KeyPoint[];
  /** How many points make a full-marks answer (defaults to all, max 4). */
  need?: number;
  model: string;
  pitfalls?: Pitfall[];
  seconds?: number;
};

type Raw = [string, Topic, 1 | 2 | 3, string, [string, string][], string, number?];

const P = (pairs: [string, string][]): KeyPoint[] =>
  pairs.map(([label, terms]) => ({ label, terms: terms.split("|").map((t) => t.trim()) }));

const RAW: Raw[] = [
  // ---------------- JavaScript ----------------
  ["js-closure", "javascript", 1, "What is a closure in JavaScript? Give a practical example of where you have used one.",
    [["Function remembers its outer (lexical) scope", "lexical|outer scope|outer function|remember|scope"], ["Variables stay alive after the outer function returns", "after the outer function|returns|still access|keeps access|persist"], ["A real use: data privacy, counters, debounce or callbacks", "private|counter|debounce|throttle|callback|event handler|memo|factory"]],
    "A closure is a function bundled with its lexical scope: an inner function keeps access to variables of the outer function even after the outer function has returned. Common uses are private state (a counter or module pattern), debounce/throttle helpers and event-handler callbacks."],
  ["js-eventloop", "javascript", 2, "Explain the JavaScript event loop. What is the difference between the microtask queue and the macrotask queue?",
    [["Single-threaded call stack", "call stack|single thread|single-thread"], ["Callbacks wait in queues until the stack is empty", "queue|callback queue|task queue"], ["Microtasks: promises, run before the next macrotask", "microtask|promise|then|queuemicrotask"], ["Macrotasks: setTimeout, setInterval, I/O", "macrotask|settimeout|setinterval|i/o|io"]],
    "JavaScript runs on one call stack. Async work is handed to the browser or libuv and its callback is queued. When the stack is empty the event loop first drains the whole microtask queue (promise .then, queueMicrotask) and only then takes the next macrotask (setTimeout, setInterval, I/O), rendering in between."],
  ["js-varletconst", "javascript", 1, "What is the difference between var, let and const?",
    [["var is function scoped, let/const are block scoped", "function scope|function scoped|block scope|block scoped"], ["Hoisting and the temporal dead zone", "hoist|temporal dead zone|tdz"], ["const cannot be reassigned but objects can still be mutated", "reassign|mutate|mutable|can still change"], ["var can be redeclared", "redeclare|re-declare"]],
    "var is function scoped, hoisted and initialised to undefined, and can be redeclared. let and const are block scoped and live in the temporal dead zone until their declaration. const blocks reassignment of the binding, but an object or array held in a const can still be mutated."],
  ["js-equality", "javascript", 1, "What is the difference between double equals and triple equals in JavaScript?",
    [["== does type coercion", "coercion|convert|converts|type conversion"], ["=== compares value and type, no coercion", "strict|value and type|same type|no coercion"], ["Example like 0 == '0' or null == undefined", "null|undefined|string|0 =="]],
    "== compares after type coercion (so 0 == '0' and null == undefined are true), while === is strict equality and requires the same type and value. Prefer === to avoid surprising conversions."],
  ["js-promise-async", "javascript", 1, "How do promises and async/await work, and how do you handle errors with them?",
    [["A promise represents a future value: pending, fulfilled, rejected", "pending|fulfilled|resolved|rejected|future value|eventual"], ["async/await is syntax on top of promises", "syntactic sugar|on top of promise|returns a promise|await"], ["Errors: try/catch or .catch()", "try|catch"], ["Run in parallel with Promise.all", "promise.all|parallel|allsettled"]],
    "A promise is a placeholder for an async result that is pending, then fulfilled or rejected. async functions always return a promise and await pauses the function until the promise settles. Handle errors with try/catch around await or .catch() on the chain, and use Promise.all / allSettled to run independent work in parallel."],
  ["js-this", "javascript", 2, "How does the this keyword work in JavaScript, and how do arrow functions change it?",
    [["this depends on how the function is called", "how it is called|call site|calling object|depends on"], ["Arrow functions take this from the surrounding scope", "arrow|lexical this|surrounding|parent scope|enclosing"], ["call, apply and bind set this explicitly", "bind|call|apply"]],
    "For normal functions this is decided at call time: the object before the dot, undefined in strict mode for a plain call, the new instance with new. call/apply/bind set it explicitly. Arrow functions have no own this; they capture it lexically from the enclosing scope, which is why they are handy for callbacks."],
  ["js-debounce", "javascript", 2, "What is the difference between debouncing and throttling? Where would you use each?",
    [["Debounce waits until events stop for a delay", "wait|stop|pause|last call|after the user stops|delay"], ["Throttle runs at most once per interval", "once every|at most|interval|fixed rate|regular"], ["Debounce example: search input", "search|input|typing|autocomplete"], ["Throttle example: scroll or resize", "scroll|resize|mousemove"]],
    "Debounce postpones the call until the events have stopped for a set delay, so only the last one runs, which suits search-as-you-type. Throttle lets the function run at most once per interval while events keep firing, which suits scroll, resize or mousemove handlers."],
  ["js-shallow-deep", "javascript", 2, "What is the difference between a shallow copy and a deep copy of an object, and how do you make each?",
    [["Shallow copy copies only the top level; nested objects are shared", "top level|reference|nested|shared"], ["Spread operator or Object.assign make shallow copies", "spread|object.assign|...|three dots"], ["Deep copy with structuredClone or JSON methods", "structuredclone|json.parse|json.stringify|lodash|clonedeep|recursive"]],
    "A shallow copy duplicates only the first level, so nested objects are still shared references; spread {...obj} and Object.assign do this. A deep copy duplicates every level, e.g. structuredClone(obj), JSON.parse(JSON.stringify(obj)) for plain data, or lodash cloneDeep."],
  ["js-array-methods", "javascript", 1, "Explain map, filter and reduce. When would you use reduce?",
    [["map transforms every item into a new array", "transform|new array|each element|every element"], ["filter keeps items that pass a condition", "condition|keep|predicate|true"], ["reduce folds the array into a single value with an accumulator", "accumulator|single value|sum|total|combine"]],
    "map returns a new array with each item transformed, filter returns the items whose callback returns true, and reduce walks the array with an accumulator to produce one value: a sum, a grouped object, a lookup map."],

  // ---------------- React ----------------
  ["react-vdom", "react", 1, "What is the virtual DOM and how does React's reconciliation work?",
    [["In-memory representation of the UI", "in memory|javascript object|lightweight copy|representation"], ["React diffs the new tree with the previous one", "diff|compare|reconciliation|previous"], ["Only the changed parts are applied to the real DOM", "only the changes|minimal|batch|update the real dom|changed"], ["Keys help identify list items", "key"]],
    "The virtual DOM is a lightweight JavaScript description of the UI. On every render React builds a new tree, diffs it against the previous one (reconciliation) and applies only the minimal set of changes to the real DOM. Element type and keys tell React which nodes to keep, move or recreate."],
  ["react-useeffect", "react", 1, "How does the useEffect hook work? Explain the dependency array and the cleanup function.",
    [["Runs side effects after render", "side effect|after render|after the component renders|api call|subscription"], ["Dependency array controls when it re-runs", "dependency|dependencies|array"], ["Empty array runs once on mount", "empty array|once|mount"], ["Cleanup runs before re-run and on unmount", "cleanup|clean up|unmount|return a function|remove listener|clear"]],
    "useEffect runs side effects after React commits a render. With no array it runs after every render, with [] only once on mount, and with [a, b] whenever those values change. The function it returns is the cleanup, run before the next effect and on unmount, to clear timers, listeners or subscriptions.",
    undefined],
  ["react-keys", "react", 1, "Why does React need a key prop on list items, and why is using the array index as a key a problem?",
    [["Keys identify items between renders", "identify|identity|unique|track"], ["Helps reconciliation reuse the right elements", "reconciliation|reuse|diff|re-render"], ["Index keys break when items are reordered, inserted or deleted", "reorder|insert|delete|remove|sort|shift"], ["Can cause wrong state or input values", "state|wrong|bug|input"]],
    "Keys give each list item a stable identity so React can match it between renders and reuse the right DOM node and state. Index keys change when items are inserted, removed or reordered, so React attaches state or input values to the wrong row. Use a stable id from the data."],
  ["react-state-props", "react", 1, "What is the difference between state and props in React?",
    [["Props are passed from the parent and are read only", "parent|read only|read-only|immutable|passed"], ["State is owned and managed inside the component", "inside|own|internal|managed by the component"], ["Changing state triggers a re-render", "re-render|rerender|render again|setstate|usestate"]],
    "Props are inputs passed down from the parent and are read only inside the child. State is data the component owns and updates with useState/setState; updating state (or receiving new props) re-renders the component."],
  ["react-memo", "react", 2, "When do you use React.memo, useMemo and useCallback? Give an example from your work.",
    [["React.memo skips re-rendering a component when props are unchanged", "react.memo|memo|same props|unchanged props|skip"], ["useMemo caches an expensive computed value", "usememo|expensive|computed|calculation|cache"], ["useCallback keeps the same function reference", "usecallback|function reference|same function|stable"], ["Don't overuse it; measure first", "overuse|profile|profiler|measure|only when|unnecessary"]],
    "React.memo wraps a component so it skips re-rendering when its props are shallow-equal. useMemo caches an expensive derived value between renders, and useCallback keeps a stable function reference so memoised children don't re-render. They cost memory and comparison work, so use them where the React Profiler shows a real problem."],
  ["react-controlled", "react", 1, "What is the difference between controlled and uncontrolled components in React forms?",
    [["Controlled: value lives in React state", "state|value prop|onchange|controlled"], ["Uncontrolled: DOM keeps the value, read with a ref", "ref|useref|dom|uncontrolled|defaultvalue"], ["Controlled allows validation on every keystroke", "validation|validate|every keystroke|instant"]],
    "In a controlled input React state is the single source of truth: value comes from state and onChange updates it, which makes validation and formatting easy. In an uncontrolled input the DOM keeps the value and you read it through a ref or on submit (defaultValue)."],
  ["react-context", "react", 2, "When would you use the Context API instead of Redux, and what is the drawback of Context?",
    [["Context avoids prop drilling for shared data", "prop drilling|share|global|pass down"], ["Good for low-frequency data like theme, auth user, language", "theme|auth|user|language|locale"], ["Every consumer re-renders when the value changes", "re-render|rerender|every consumer|performance"], ["Redux for large, frequently changing state with devtools/middleware", "redux|devtools|middleware|large|complex"]],
    "Context removes prop drilling for data many components need but that changes rarely, such as theme, locale or the logged-in user. Every consumer re-renders when the provider value changes, so for large or frequently-updated state with debugging and middleware needs, Redux (Toolkit) scales better."],
  ["react-custom-hook", "react", 2, "What is a custom hook? Describe one you have written or would write.",
    [["A function starting with use that reuses stateful logic", "use|reuse|reusable|share logic|stateful logic"], ["Can call other hooks inside", "usestate|useeffect|other hooks|hooks inside"], ["A concrete example like useFetch, useDebounce, useAuth", "usefetch|usedebounce|useauth|uselocalstorage|example|fetch"]],
    "A custom hook is a function whose name starts with use and that calls other hooks to package reusable stateful logic, for example useFetch (loading/error/data state around an API call) or useDebounce for a search box. Each component that calls it gets its own independent state."],
  ["react-lifting", "react", 1, "What does lifting state up mean in React?",
    [["Move shared state to the closest common parent", "common parent|parent|closest|ancestor"], ["Pass data and callbacks down as props", "props|callback|pass down"], ["Keeps siblings in sync with one source of truth", "sibling|sync|single source|source of truth"]],
    "When two siblings need the same data, you move that state to their closest common parent and pass the value plus an updater callback down as props, so there is a single source of truth."],
  ["react-lazy", "react", 2, "How do code splitting and React.lazy improve load time?",
    [["Split the bundle into smaller chunks", "chunk|split|bundle|smaller"], ["Load components only when needed", "on demand|when needed|lazy|dynamic import|import()"], ["Suspense shows a fallback while loading", "suspense|fallback|loader|spinner"]],
    "Code splitting breaks the JavaScript bundle into chunks; React.lazy with a dynamic import() loads a component's chunk only when it is first rendered, and Suspense shows a fallback meanwhile. The first page downloads and parses less code, so it becomes interactive sooner."],
  ["react-error-boundary", "react", 3, "What is an error boundary in React and what can it not catch?",
    [["Catches render errors in its child tree and shows a fallback", "fallback|catch|child|crash"], ["Implemented with componentDidCatch / getDerivedStateFromError", "componentdidcatch|getderivedstatefromerror|class component"], ["Does not catch event handlers, async code or server errors", "event handler|async|settimeout|promise|server"]],
    "An error boundary is a class component using getDerivedStateFromError/componentDidCatch that catches errors thrown while rendering its children and shows a fallback UI instead of unmounting the whole app. It does not catch errors in event handlers, async callbacks or promises, which need try/catch."],

  // ---------------- Next.js ----------------
  ["next-rendering", "nextjs", 2, "Explain SSR, SSG and ISR in Next.js. When would you use each?",
    [["SSR renders on each request", "each request|every request|server side|getserversideprops|request time"], ["SSG renders at build time", "build time|static|getstaticprops|pre-render"], ["ISR regenerates static pages after a revalidate time", "revalidate|incremental|regenerate|isr"], ["Choice depends on how fresh the data must be / SEO", "fresh|seo|dynamic|personal|frequently"]],
    "SSR builds the HTML on every request (fresh, personalised data, slower). SSG builds pages once at build time (fastest, for content that rarely changes). ISR serves static pages but regenerates them in the background after a revalidate interval, mixing speed with freshness. All three give crawlable HTML for SEO."],
  ["next-app-router", "nextjs", 2, "What are server components and client components in the Next.js App Router?",
    [["Server components render on the server and send no JS", "server|no javascript|less javascript|bundle|default"], ["Client components need 'use client' for state, effects, events", "use client|usestate|useeffect|onclick|interactive|browser"], ["Server components can fetch data directly / access secrets", "fetch|database|secret|data|async"]],
    "In the App Router components are server components by default: they render on the server, can fetch data or read secrets directly, and ship no JavaScript to the browser. Anything interactive (state, effects, event handlers, browser APIs) must be a client component marked 'use client'."],
  ["next-routing", "nextjs", 1, "How does routing work in Next.js, including dynamic routes?",
    [["File-system based routing", "file|folder|file system|pages|app directory"], ["Dynamic segments with square brackets", "bracket|[id]|dynamic|slug|params"], ["Link component / navigation without full reload", "link|router|navigate|client side"]],
    "Next.js maps files/folders to routes (pages/ or app/). A segment in square brackets like [id] is dynamic and its value arrives in params. The Link component and router do client-side navigation without a full page reload."],
  ["next-api", "nextjs", 2, "How do you build an API endpoint in Next.js and when would you still use a separate Express backend?",
    [["Route handlers / API routes in the app or pages folder", "route handler|api route|route.ts|pages/api|api folder"], ["Export GET/POST handlers that return a response", "get|post|response|handler"], ["Separate backend for heavy, long-running, websocket or shared services", "separate|express|long running|websocket|scale|shared|microservice"]],
    "In the App Router you create app/api/x/route.ts and export GET/POST functions returning a Response (pages/api in the Pages Router). They run as serverless functions, fine for light endpoints. A separate Node/Express service fits long-running jobs, websockets, heavy processing or an API shared by several clients."],
  ["next-image-perf", "nextjs", 2, "What does Next.js do out of the box to make a site fast?",
    [["Automatic code splitting per route", "code splitting|per page|per route|chunk"], ["Image optimization with next/image", "image|next/image|lazy load|webp"], ["Pre-rendering / caching", "pre-render|static|ssr|ssg|cache|prefetch"], ["Link prefetching", "prefetch|link"]],
    "Next.js splits code per route, pre-renders HTML (static or server), prefetches linked pages in the viewport, optimises images with next/image (resizing, lazy loading, modern formats) and fonts with next/font, and caches fetches and static assets."],

  // ---------------- Node ----------------
  ["node-single-thread", "node", 2, "Node.js is single threaded. How does it handle many concurrent requests?",
    [["Event loop with non-blocking I/O", "event loop|non-blocking|non blocking|asynchronous|async"], ["libuv thread pool handles file system, crypto etc.", "libuv|thread pool|os|kernel"], ["CPU-heavy work blocks the loop; use worker threads or cluster", "cpu|block|worker thread|cluster|child process"]],
    "JavaScript runs on one thread, but I/O is non-blocking: Node hands network and file work to the OS and the libuv thread pool and continues serving other requests; callbacks run on the event loop when results arrive. CPU-heavy work blocks everything, so move it to worker threads, cluster mode or a separate service."],
  ["node-streams", "node", 3, "What are streams in Node.js and why would you use them?",
    [["Process data in chunks instead of loading it all in memory", "chunk|piece|memory|large file|buffer"], ["Readable, writable, duplex, transform", "readable|writable|duplex|transform"], ["pipe with backpressure", "pipe|backpressure|pipeline"]],
    "Streams process data piece by piece instead of loading it all into memory, which matters for large files, uploads and HTTP responses. There are readable, writable, duplex and transform streams; pipe/pipeline connects them and handles backpressure."],
  ["node-modules", "node", 1, "What is the difference between CommonJS and ES modules in Node.js?",
    [["CommonJS uses require and module.exports", "require|module.exports"], ["ES modules use import and export", "import|export"], ["ESM is static/async, enabled with type module or .mjs", "type module|mjs|static|async|tree shaking"]],
    "CommonJS loads synchronously with require() and module.exports. ES modules use import/export, are statically analysable (tree shaking) and load asynchronously; Node treats files as ESM with .mjs or \"type\": \"module\" in package.json."],
  ["node-env", "node", 1, "How do you manage configuration and secrets like API keys in a Node.js app?",
    [["Environment variables via process.env", "environment variable|process.env|env"], ["dotenv / .env file kept out of git", "dotenv|.env|gitignore|not commit"], ["Different config per environment / secret manager", "production|staging|secret manager|vault|vercel|per environment"]],
    "Read config from environment variables (process.env), loading a local .env with dotenv in development and never committing it (.gitignore). Production secrets live in the hosting platform's env settings or a secret manager, with separate values per environment."],

  // ---------------- Express ----------------
  ["express-middleware", "express", 1, "What is middleware in Express? Give examples of middleware you have written.",
    [["Function with req, res and next in the request pipeline", "req|res|next|pipeline|request response"], ["Runs in order and can end the request or call next", "order|sequence|call next|end the request"], ["Examples: auth check, logging, body parsing, error handler", "auth|jwt|logging|logger|body parser|express.json|cors|error"]],
    "Middleware are functions (req, res, next) that run in order for each request; each can read or modify the request, end it with a response, or call next() to pass control. Typical ones: express.json body parsing, CORS, a logger, an auth middleware that verifies the JWT, and an error handler with four arguments."],
  ["express-errors", "express", 2, "How do you handle errors centrally in an Express API?",
    [["Error-handling middleware with four arguments", "err, req, res, next|four argument|4 argument|error middleware|error handler"], ["Pass errors with next(err) or wrap async handlers", "next(err)|next with error|async handler|wrapper|try catch"], ["Return proper status codes and a consistent JSON shape", "status code|400|404|500|json|message"]],
    "Register an error middleware (err, req, res, next) after all routes. Route handlers call next(err) or are wrapped so rejected promises reach it. It maps errors to proper status codes (400, 401, 404, 500) with a consistent JSON body and logs the details without leaking stack traces."],
  ["express-structure", "express", 2, "How do you structure an Express project so it stays maintainable?",
    [["Separate routes, controllers, services / models (MVC)", "mvc|controller|route|service|model"], ["Middleware folder and central error handling", "middleware|error"], ["Config and environment separated", "config|env"]],
    "Use an MVC-style layout: routes only map URLs, controllers handle request/response, services hold business logic and models define Mongoose schemas. Shared middleware (auth, validation, errors) and config/env loading live in their own folders."],
  ["express-validation", "express", 2, "How do you validate request data in an Express API?",
    [["Validate body, params and query before using them", "body|params|query|input"], ["Use a schema library (Joi, Zod, express-validator, Yup)", "joi|zod|express-validator|yup|schema"], ["Return 400 with clear messages", "400|bad request|error message"]],
    "Validate every input (body, params, query) at the edge with a schema library such as Joi, Zod or express-validator, usually as middleware, and reject bad input with a 400 and clear field messages before it reaches the database."],

  // ---------------- MongoDB ----------------
  ["mongo-indexing", "mongodb", 2, "What is an index in MongoDB and how does it speed up queries? Are there downsides?",
    [["Index is a sorted data structure (B-tree) on fields", "b-tree|btree|sorted|data structure"], ["Avoids a full collection scan", "collection scan|scan|faster lookup|without scanning"], ["Compound indexes and field order", "compound|order|multiple fields"], ["Downsides: slower writes, extra storage", "write|insert|storage|memory|slower"]],
    "An index is a B-tree on one or more fields, so MongoDB can find matching documents without scanning the whole collection. Compound indexes cover multi-field queries (field order matters, check with explain()). Each index costs storage and slows inserts/updates, so index the queries you actually run."],
  ["mongo-embed-ref", "mongodb", 2, "When do you embed documents and when do you reference them in MongoDB?",
    [["Embed when data is read together / one-to-few", "embed|together|one to few|one-to-few|nested"], ["Reference when data is large, shared or grows unbounded", "reference|objectid|ref|unbounded|many|shared"], ["populate / $lookup to join references", "populate|lookup|join"]],
    "Embed data that is always read with its parent and stays small (one-to-few, e.g. an address in a user). Reference with an ObjectId when the related data is large, shared between documents or grows without limit (orders of a user, products), and join it with populate() or $lookup."],
  ["mongo-aggregation", "mongodb", 2, "What is the aggregation pipeline in MongoDB? Give an example.",
    [["A sequence of stages transforming documents", "stage|pipeline|sequence"], ["Stages like $match, $group, $project, $sort, $lookup", "$match|match|group|project|sort|lookup"], ["Example such as totals per category or monthly revenue", "total|sum|count|per|revenue|report"]],
    "The aggregation pipeline passes documents through stages: $match filters, $group computes sums or counts, $project reshapes, $sort orders, $lookup joins another collection. For example: match delivered orders, group by month summing amount, sort by month to build a revenue report."],
  ["mongo-mongoose", "mongodb", 1, "Why use Mongoose with MongoDB? What do schemas and middleware give you?",
    [["Schemas define structure and types", "schema|structure|type"], ["Validation rules on fields", "validation|required|validate"], ["Middleware/hooks like pre save (e.g. hash password)", "pre|hook|middleware|save|hash"], ["populate for references", "populate|reference"]],
    "Mongoose is an ODM: schemas give documents a structure with types, defaults and validation; models give a clean query API; pre/post hooks run logic like hashing a password before save; and populate() resolves references."],
  ["mongo-transactions", "mongodb", 3, "Does MongoDB support transactions? When would you need them?",
    [["Multi-document ACID transactions are supported (replica set)", "acid|multi document|multi-document|replica set|session"], ["Needed when several documents must change together", "together|all or nothing|atomic|consistency|stock|payment|order"], ["Single-document writes are already atomic", "single document|already atomic"]],
    "Single-document writes are always atomic. Since 4.0 MongoDB supports multi-document ACID transactions on replica sets using sessions; use them when several documents must change all-or-nothing, e.g. placing an order and decrementing stock, or the winning bid and the auction status."],

  // ---------------- TypeScript ----------------
  ["ts-why", "typescript", 1, "Why use TypeScript over plain JavaScript?",
    [["Static types catch errors at compile time", "compile|static|catch errors|before runtime|type check"], ["Better editor autocomplete and refactoring", "autocomplete|intellisense|refactor|editor"], ["Types document the code / contracts", "document|contract|interface|readable|self documenting"]],
    "TypeScript adds static types that catch mistakes at compile time instead of in production, gives strong autocomplete and safe refactoring in the editor, and documents data shapes and API contracts through interfaces and types."],
  ["ts-interface-type", "typescript", 2, "What is the difference between an interface and a type alias in TypeScript?",
    [["Both describe object shapes", "shape|object|describe"], ["Interfaces can be extended and merged", "extend|merge|declaration merging|implements"], ["Type aliases support unions, intersections, primitives", "union|intersection|primitive|tuple||"]],
    "Both can describe object shapes. Interfaces can be extended and support declaration merging, and classes can implement them. Type aliases can also name unions, intersections, tuples, primitives and mapped/conditional types."],
  ["ts-generics", "typescript", 2, "What are generics in TypeScript? Give an example.",
    [["Type parameters that make code reusable across types", "type parameter|reusable|any type|<t>|placeholder"], ["Keep type safety instead of using any", "any|type safe|safety"], ["Example like a generic API response or useState<T>", "response|usestate|array|example|function"]],
    "Generics are type parameters (<T>) that let a function, component or type work with many types while keeping type safety, unlike any. Example: function fetchJson<T>(url): Promise<T>, or ApiResponse<User>, or useState<User | null>(null)."],
  ["ts-unknown-any", "typescript", 3, "What is the difference between any, unknown and never in TypeScript?",
    [["any disables type checking", "disable|turns off|no checking|anything"], ["unknown must be narrowed before use", "narrow|check|type guard|typeof|safe"], ["never is for values that can't happen (exhaustive checks)", "never|exhaustive|impossible|throws"]],
    "any switches type checking off. unknown accepts any value but forces you to narrow it (typeof, instanceof, type guards) before use, so it is the safe choice for untrusted data. never is the type of values that cannot exist, used for functions that throw and exhaustive switch checks."],

  // ---------------- Redux ----------------
  ["redux-flow", "redux", 1, "Explain the Redux data flow.",
    [["Single store holds the state", "store|single source|global state"], ["Components dispatch actions", "dispatch|action"], ["Reducers are pure functions returning new state", "reducer|pure|new state|immutable"], ["Components subscribe/select state (useSelector)", "useselector|subscribe|selector|connect"]],
    "The whole app state lives in one store. A component dispatches an action describing what happened, pure reducers take the current state and the action and return a new state immutably, and components read the pieces they need with useSelector and re-render when those change."],
  ["redux-toolkit", "redux", 2, "What does Redux Toolkit improve over classic Redux?",
    [["createSlice generates actions and reducers", "createslice|slice"], ["Immer lets you write 'mutating' code safely", "immer|mutate|mutating"], ["configureStore sets up devtools and middleware", "configurestore|devtools|middleware|thunk"], ["createAsyncThunk / RTK Query for async", "createasyncthunk|thunk|rtk query|async"]],
    "Redux Toolkit removes boilerplate: createSlice generates action creators and reducers together, Immer lets reducers write mutating-looking code that stays immutable, configureStore wires devtools and thunk middleware, and createAsyncThunk or RTK Query handle async calls with loading/error states."],
  ["redux-async", "redux", 2, "How do you handle API calls in Redux?",
    [["Middleware such as thunk", "thunk|middleware|saga"], ["createAsyncThunk with pending, fulfilled, rejected", "pending|fulfilled|rejected|createasyncthunk"], ["Track loading and error state", "loading|error|status"]],
    "Reducers must stay pure, so API calls go through middleware like redux-thunk. With Redux Toolkit, createAsyncThunk dispatches pending/fulfilled/rejected actions and extraReducers store loading, data and error, which the UI uses to show spinners and messages."],

  // ---------------- REST ----------------
  ["rest-methods", "rest", 1, "Explain the common HTTP methods and status codes you use when building a REST API.",
    [["GET read, POST create, PUT/PATCH update, DELETE remove", "get|post|put|patch|delete"], ["2xx success like 200, 201", "200|201|204|success"], ["4xx client errors like 400, 401, 403, 404", "400|401|403|404|client error"], ["5xx server errors", "500|server error|5xx"]],
    "GET reads, POST creates, PUT replaces, PATCH partially updates and DELETE removes. Success is 200 OK, 201 Created, 204 No Content; client errors are 400 bad input, 401 not authenticated, 403 forbidden, 404 not found, 409 conflict; 500 means the server failed."],
  ["rest-put-patch", "rest", 1, "What is the difference between PUT and PATCH?",
    [["PUT replaces the whole resource", "replace|whole|entire|full"], ["PATCH updates only some fields", "partial|some fields|only the fields|specific"], ["PUT is idempotent", "idempotent"]],
    "PUT sends the complete representation and replaces the resource (idempotent), while PATCH sends only the fields that change."],
  ["rest-pagination", "rest", 2, "How would you implement pagination for an API that returns thousands of records?",
    [["limit/page or skip based pagination", "limit|page|skip|offset"], ["Cursor based pagination for large or changing data", "cursor|last id|after|keyset"], ["Return total or next page info", "total|next|has more|count"], ["Index and sort on a stable field", "index|sort|stable"]],
    "Accept page & limit (skip/limit) for simple cases, or a cursor such as the last _id/createdAt for large or live data since skip gets slow. Sort on a stable indexed field and return the items plus total or a nextCursor/hasMore flag."],
  ["rest-idempotency", "rest", 3, "What does idempotent mean for an API, and how do you protect a payment or order endpoint from double submission?",
    [["Same request repeated gives the same result", "same result|repeat|multiple times|no extra effect"], ["GET, PUT, DELETE are idempotent; POST is not", "post is not|post|get|put|delete"], ["Idempotency key / unique constraint / disable button", "idempotency key|unique|duplicate|disable|lock"]],
    "An idempotent request can be repeated with the same effect as doing it once (GET, PUT, DELETE); POST is not. For orders or payments, send an idempotency key the server stores and checks, add unique constraints, and disable the submit button while the request is in flight."],
  ["rest-cors", "rest", 2, "What is CORS and how do you fix a CORS error?",
    [["Browser security policy for cross-origin requests", "browser|origin|cross origin|domain|security"], ["Server must send Access-Control-Allow-Origin headers", "access-control-allow-origin|header|allow origin"], ["Preflight OPTIONS request", "preflight|options"], ["Fix on server with cors middleware / allowed origins", "cors middleware|cors package|whitelist|allowed origin|server"]],
    "CORS is the browser rule that blocks a page from reading responses from another origin unless the server allows it. The server must answer with Access-Control-Allow-Origin (and for non-simple requests handle the OPTIONS preflight). Fix it on the server, e.g. the cors middleware with an allow-list of origins, not on the frontend."],

  // ---------------- Auth / security ----------------
  ["auth-jwt", "auth", 1, "How does JWT authentication work end to end?",
    [["Server signs a token after login", "sign|login|issue|generate"], ["Token has header, payload, signature", "header|payload|signature|claims"], ["Client sends it in Authorization Bearer header or cookie", "authorization|bearer|header|cookie"], ["Server verifies signature and expiry on each request", "verify|expiry|expire|secret|middleware"]],
    "After a successful login the server signs a JWT (header, payload with user id/role and expiry, signature) with a secret. The client sends it on each request in the Authorization: Bearer header or an httpOnly cookie, and auth middleware verifies the signature and expiry before allowing the route."],
  ["auth-bcrypt", "auth", 1, "How should passwords be stored, and why use bcrypt?",
    [["Never store plain text; store a hash", "hash|never plain|plain text"], ["bcrypt adds a salt", "salt"], ["Slow / cost factor resists brute force", "slow|cost|rounds|brute force"], ["Compare with bcrypt.compare at login", "compare"]],
    "Never store passwords in plain text. bcrypt hashes them with a random salt and a configurable cost factor that makes brute force slow; at login bcrypt.compare checks the entered password against the stored hash."],
  ["auth-rbac", "auth", 2, "How did you implement role-based access control? How do you enforce it on both frontend and backend?",
    [["Roles stored on the user / in the token", "role|token|user model|claim"], ["Backend middleware checks the role on every protected route", "middleware|backend|server|every request|authorize"], ["Frontend hides routes/UI with protected routes", "protected route|route guard|hide|conditional|frontend"], ["Backend is the real enforcement (frontend alone is not secure)", "not secure|bypass|real check|always check on server|trust"]],
    "Each user has a role (e.g. buyer, seller, admin) stored in the database and the JWT. An authorize(...roles) middleware checks it on every protected API, and ownership checks make sure users only modify their own records. The frontend uses route guards and conditional rendering for UX, but the backend check is the real security."],
  ["auth-storage", "auth", 2, "Where should you store a JWT in the browser: localStorage or cookies? What are the risks?",
    [["localStorage is readable by JavaScript, vulnerable to XSS", "xss|javascript can read|script"], ["httpOnly cookie can't be read by JS", "httponly|http only"], ["Cookies need CSRF protection (SameSite)", "csrf|samesite|same site"], ["Short expiry plus refresh token", "refresh|expiry|short"]],
    "Tokens in localStorage are readable by any script, so an XSS bug leaks them. An httpOnly, Secure cookie can't be read by JavaScript; it needs CSRF protection such as SameSite. Combine short-lived access tokens with a refresh token."],
  ["auth-xss-csrf", "auth", 3, "What are XSS and CSRF attacks and how do you prevent them?",
    [["XSS injects scripts into a page", "inject|script|xss"], ["Prevent XSS by escaping/sanitising output, avoid dangerouslySetInnerHTML, CSP", "escape|sanitize|sanitise|dangerouslysetinnerhtml|csp|content security"], ["CSRF makes the browser send authenticated requests from another site", "csrf|forged|another site|cookie"], ["Prevent CSRF with SameSite cookies or CSRF tokens", "samesite|csrf token|token"]],
    "XSS injects attacker script into your page (stored or reflected) to steal data; prevent it by escaping output (React does by default), sanitising any HTML, avoiding dangerouslySetInnerHTML and adding a CSP. CSRF tricks a logged-in browser into sending a request from another site using its cookies; prevent it with SameSite cookies and CSRF tokens."],

  // ---------------- Performance ----------------
  ["perf-react", "performance", 2, "A React page feels slow. How would you find and fix the problem?",
    [["Measure first with React Profiler / Chrome DevTools / Lighthouse", "profiler|devtools|lighthouse|measure|performance tab"], ["Reduce unnecessary re-renders with memo, useMemo, useCallback", "re-render|memo|usememo|usecallback"], ["Virtualise long lists / paginate", "virtual|windowing|react-window|pagination|long list"], ["Code splitting, lazy loading, image optimisation", "code split|lazy|image|bundle"]],
    "Measure first: React Profiler for slow renders, Chrome Performance and Lighthouse for load. Then fix the cause: stop needless re-renders (memo, useMemo, useCallback, moving state down), virtualise long lists, debounce expensive handlers, and cut load time with code splitting, lazy loading and optimised images."],
  ["perf-web", "performance", 2, "What are Core Web Vitals and how do you improve them?",
    [["LCP: largest contentful paint (load)", "lcp|largest contentful"], ["CLS: layout shift", "cls|layout shift"], ["INP/FID: responsiveness", "inp|fid|interaction|input delay"], ["Fixes: image sizes, lazy load, less JS, caching", "image|lazy|cache|cdn|reduce javascript|bundle|preload"]],
    "Core Web Vitals are LCP (how fast the main content appears), CLS (visual stability) and INP (responsiveness to input). Improve them with optimised, correctly sized images, preloading key assets, fixed dimensions for media, less and split JavaScript, caching and a CDN."],

  // ---------------- CSS ----------------
  ["css-flex-grid", "css", 1, "When do you use Flexbox and when do you use CSS Grid?",
    [["Flexbox is one-dimensional (row or column)", "one dimension|one-dimensional|row or column|single axis"], ["Grid is two-dimensional (rows and columns)", "two dimension|two-dimensional|rows and columns"], ["Examples: navbar/alignment vs page layout/cards", "navbar|align|center|layout|card|gallery"]],
    "Flexbox lays items out along one axis, great for nav bars, toolbars and centring. Grid controls rows and columns together, great for page layouts and card galleries. They are often combined."],
  ["css-responsive", "css", 1, "How do you make a website responsive?",
    [["Mobile-first with media queries / breakpoints", "media quer|breakpoint|mobile first|mobile-first"], ["Fluid units like %, rem, vw and flex/grid", "rem|%|percent|vw|fluid|flex|grid"], ["Responsive images and viewport meta tag", "viewport|image|srcset"], ["Test on devices / DevTools device mode", "test|device|devtools"]],
    "Start mobile-first, use fluid layouts with flex/grid and relative units (%, rem, vw), add media-query breakpoints (or Tailwind's sm/md/lg prefixes), serve responsive images, set the viewport meta tag and test in DevTools device mode and real phones."],
  ["css-tailwind", "css", 2, "What are the pros and cons of Tailwind CSS?",
    [["Utility classes, fast to build, consistent design tokens", "utility|fast|consistent|design system|spacing"], ["Unused CSS purged, small bundle", "purge|unused|small|bundle"], ["Cons: long class lists / readability", "long class|readability|cluttered|messy|verbose"]],
    "Tailwind gives small utility classes for spacing, colour and layout, so UIs are built quickly and consistently from one design scale, and unused classes are removed from the final CSS. The downside is long class strings in markup, handled with components or @apply."],

  // ---------------- Git ----------------
  ["git-merge-rebase", "git", 2, "What is the difference between git merge and git rebase?",
    [["Merge keeps history and adds a merge commit", "merge commit|keeps history|preserve"], ["Rebase replays commits for a linear history", "linear|replay|rewrite|clean history"], ["Don't rebase shared/public branches", "shared|public|pushed|force"]],
    "merge joins branches with a merge commit and keeps the real history. rebase replays your commits on top of another branch, giving a linear history but rewriting commits, so never rebase branches others are already using."],
  ["git-conflict", "git", 1, "How do you resolve a merge conflict, and what is your pull-request workflow?",
    [["Pull latest, find conflict markers, choose/combine changes", "conflict marker|<<<|combine|choose|manually|markers"], ["Test, then commit and push", "test|commit|push"], ["Feature branches and PRs with code review", "branch|pull request|pr|review"]],
    "Work on a feature branch, pull/rebase the latest main, open the conflicted files, resolve the <<<<<<< ===== >>>>>>> sections by keeping or combining changes, run the app/tests, commit and push. Then open a pull request for code review before merging."],

  // ---------------- Forms ----------------
  ["forms-formik", "forms", 2, "How do Formik and Yup work together for form validation?",
    [["Formik manages form values, errors, touched and submit", "values|errors|touched|submit|handlechange"], ["Yup defines a validation schema", "yup|schema|object|string().required"], ["validationSchema connects them and shows field errors", "validationschema|error message|field error"]],
    "Formik manages form state: values, errors, touched fields and submission. Yup describes the rules as a schema (string().email().required(), number().min()). Passing it as validationSchema makes Formik validate on change/blur and show each field's error message, blocking submit until valid."],
  ["forms-multistep", "forms", 2, "How would you build a long multi-step form without losing the user's data between steps?",
    [["Keep all values in one parent state / form library / Redux", "parent|single state|formik|redux|context|one form"], ["Validate each step before moving on", "validate|each step|per step|before next"], ["Persist drafts (localStorage or backend)", "localstorage|save draft|persist|backend|autosave"]],
    "Keep one form state for all steps (one Formik form, a parent component, or a Redux slice), render steps from it, validate only the current step's fields before Next, and persist drafts to localStorage or the backend so a refresh doesn't lose data."],

  // ---------------- Python (Harshank's current work) ----------------
  ["py-tests", "python", 2, "How do you write automated tests in Python with pytest? What makes a test reliable?",
    [["Test functions with assert", "assert|test_|function"], ["Fixtures for setup", "fixture|setup"], ["Cover edge cases and failure paths", "edge case|failure|error|negative"], ["Deterministic: no flaky timing or randomness", "deterministic|flaky|random|isolated|independent"]],
    "pytest discovers test_ functions and uses plain assert. Fixtures provide setup such as temp directories or sample data. Good tests cover the happy path plus edge cases and failure paths, and are deterministic and independent: no reliance on timing, network or random state."],
  ["py-basics", "python", 1, "What is the difference between a list, a tuple and a dictionary in Python?",
    [["List: ordered and mutable", "mutable|list|change"], ["Tuple: ordered and immutable", "immutable|tuple|cannot change"], ["Dict: key-value pairs with fast lookup", "key|value|lookup|hash"]],
    "A list is an ordered, mutable sequence; a tuple is ordered but immutable (can be a dict key); a dictionary maps keys to values with fast hash-based lookup."],

  // ---------------- Realtime ----------------
  ["rt-websocket", "realtime", 2, "How would you show live bid or chat updates without page reloads?",
    [["WebSockets / Socket.IO for a persistent two-way connection", "websocket|socket.io|socket|two way|persistent"], ["Server broadcasts events to rooms/clients", "broadcast|emit|room|event|push"], ["Alternatives: polling, SSE, Supabase realtime", "poll|sse|server sent|supabase|realtime|subscription"], ["Handle race conditions / validate bids on server", "race|concurrent|server validation|highest bid|atomic|conflict"]],
    "Use a persistent connection: WebSockets (e.g. Socket.IO) or a realtime service like Supabase subscriptions; the server validates each bid or message, saves it, and broadcasts an event to everyone in that auction/chat room, and clients update state. Polling or SSE are simpler fallbacks. Validate on the server atomically to avoid two winning bids."],

  // ---------------- Testing ----------------
  ["test-frontend", "testing", 2, "How do you test React components?",
    [["Jest / Vitest as the test runner", "jest|vitest|runner"], ["React Testing Library: test behaviour like a user", "testing library|rtl|user|behaviour|behavior|screen"], ["Mock API calls", "mock|msw|fake"], ["Unit vs integration vs end-to-end (Cypress/Playwright)", "unit|integration|end to end|e2e|cypress|playwright"]],
    "Use Jest or Vitest with React Testing Library to render a component and interact with it like a user (getByRole, userEvent) asserting on what is shown, mocking API calls (e.g. MSW). Add a few end-to-end tests with Playwright or Cypress for critical flows."],

  // ---------------- Design ----------------
  ["design-ecom", "design", 3, "Design the backend for a multi-vendor e-commerce site with live auctions. What collections and APIs would you create?",
    [["Collections: users/vendors, products, orders, bids/auctions", "user|vendor|seller|product|order|bid|auction"], ["Auth and roles for buyer, seller, admin", "role|rbac|buyer|seller|admin|auth"], ["Realtime bidding and atomic highest-bid update", "realtime|socket|atomic|highest|transaction"], ["Indexes, pagination, caching for scale", "index|pagination|cache|redis|scale"]],
    "Collections: users (role buyer/seller/admin), stores/vendors, products, auctions (product, start/end, current highest bid), bids, orders. REST APIs per resource behind JWT + role middleware. Bids go through an atomic update (findOneAndUpdate with bid > current) and are broadcast over websockets; a scheduled job closes auctions and picks the winner. Index product/category and auction end time, paginate lists, cache hot reads."],
  ["design-url", "design", 3, "How would you design a URL shortener?",
    [["Generate a short unique code (base62 / hash / counter)", "base62|hash|unique|short code|nanoid|counter"], ["Store code to URL mapping with an index", "database|mapping|index|store"], ["Redirect with 301/302 and cache hot links", "redirect|301|302|cache|redis"], ["Handle collisions, analytics, expiry", "collision|analytics|expir|rate limit"]],
    "POST /shorten creates a short code (base62 of an auto-increment id, or a random nanoid with a collision check) stored with the long URL under a unique index. GET /:code looks it up (cached in Redis for hot links) and returns a 301/302 redirect. Add expiry, click analytics and rate limiting."],
  ["design-ratelimit", "design", 3, "How would you add rate limiting to a public API?",
    [["Limit requests per user/IP per time window", "per ip|per user|window|requests per|limit"], ["Algorithms: fixed window, sliding window, token bucket", "token bucket|sliding|fixed window|leaky"], ["Shared store like Redis across servers", "redis|shared|store|distributed"], ["Return 429 with retry info", "429|too many|retry-after|retry after"]],
    "Count requests per API key/user/IP within a time window using a token bucket or sliding window, store the counters in Redis so all servers share them (express-rate-limit with a Redis store), and reply 429 Too Many Requests with a Retry-After header."],
];

const BEHAVIORAL: [string, string, [string, string][], string][] = [
  ["beh-challenge", "Tell me about the most challenging technical problem you solved. What was the situation, what did you do and what was the result?",
    [["Describes the situation / problem", "problem|issue|situation|challenge|bug"], ["Explains own actions", "i |i did|i built|i fixed|i implemented|my approach|i debugged"], ["Explains the result or impact", "result|improved|reduced|fixed|delivered|faster|impact|outcome"], ["What was learned", "learn|lesson|next time"]],
    "Use STAR: briefly set the situation, your task, the concrete actions you personally took (tools, debugging steps, trade-offs) and a measurable result, then what you learned."],
  ["beh-deadline", "Tell me about a time you had a tight deadline. How did you manage it?",
    [["Prioritised the most important work", "priorit|important|must have|scope|mvp"], ["Communicated with team / manager / client", "communicat|manager|lead|client|team|informed|update"], ["Planned or broke work into tasks", "plan|break|task|split|schedule"], ["Delivered result", "deliver|on time|completed|shipped|met"]],
    "Explain how you clarified scope, prioritised must-haves, broke the work into tasks, communicated progress or risks early, and what you delivered on time."],
  ["beh-conflict", "Describe a disagreement with a teammate or reviewer about a technical decision. How did you handle it?",
    [["Listened to the other view", "listen|understand|their point|perspective"], ["Used data, examples or a quick test to decide", "data|example|test|prototype|benchmark|evidence|pros and cons"], ["Stayed respectful and reached agreement", "agree|respect|compromise|consensus|together|discussion"], ["Outcome", "result|decided|outcome|went with|final"]],
    "Show you listened, compared options with evidence (a small prototype, benchmark or pros/cons), kept it respectful, reached a decision and moved on as a team."],
  ["beh-mistake", "Tell me about a mistake you made at work and what you did about it.",
    [["Owns the mistake honestly", "i made|my mistake|i missed|i forgot|my fault|i broke"], ["Fixed it quickly", "fix|rollback|hotfix|resolved|corrected"], ["Communicated", "inform|told|communicat|reported|team|lead"], ["Prevention / learning", "learn|prevent|test|checklist|review|now i"]],
    "Own it plainly, explain how you fixed it and who you informed, and what you changed (tests, checklist, review) so it does not happen again."],
  ["beh-learning", "How do you learn a new technology quickly? Give a recent example.",
    [["Uses official docs / courses", "documentation|docs|official|course|tutorial"], ["Builds something hands-on", "build|project|practice|hands on|small app|prototype"], ["Concrete recent example", "recently|example|learned|last"], ["Applies it at work", "work|production|team|applied"]],
    "Start with official docs, build a small hands-on prototype, then apply it to a real task; name a concrete recent example and what you shipped with it."],
  ["beh-why", "Why are you looking for a new role and what are you looking for in your next team?",
    [["Positive reason (growth, impact, learning)", "growth|grow|learn|impact|challenge|opportunit"], ["What they want in the team/role", "team|role|product|mentor|ownership|culture"], ["Links to own skills", "react|node|mern|full stack|frontend|backend|experience|skill"]],
    "Keep it positive: the growth or impact you want, the kind of product and team, and how your current skills fit what they need. Never criticise the current employer."],
  ["beh-review", "How do you give and receive code review feedback?",
    [["Receives feedback openly", "open|accept|learn|feedback|improve"], ["Gives specific, kind, actionable comments", "specific|actionable|suggest|kind|respect|explain why"], ["Checks readability, bugs, tests, performance", "readab|bug|test|performance|edge case|naming"]],
    "Treat review as shared ownership: accept feedback without ego, ask questions, and when reviewing give specific, kind, actionable comments covering correctness, edge cases, readability, tests and performance."],
  ["hr-strengths", "What are your biggest strengths and one weakness you are actively working on?",
    [["A real strength with an example", "strength|good at|example|for example|project"], ["An honest weakness", "weakness|improve|working on|struggle"], ["What you are doing about it", "practice|course|learn|feedback|plan|now i"]],
    "Name one or two strengths backed by a concrete example from your work, then a genuine (not fake) weakness and the specific steps you are taking to improve it."],
  ["hr-5years", "Where do you see yourself in the next three to five years?",
    [["Technical growth", "senior|architect|full stack|expert|deeper|system design|grow"], ["Ownership or leadership", "lead|own|mentor|responsib|team"], ["Fit with this company", "company|product|here|team|contribute"]],
    "Show ambition that fits the role: becoming a stronger engineer (system design, ownership of features), mentoring others, and growing with the company's product."],
  ["hr-pressure", "Tell me about a time you worked under pressure or with an unclear requirement. What did you do?",
    [["Situation", "situation|when|project|client|deadline"], ["Clarified / asked questions", "clarif|ask|question|discuss|confirm|requirement"], ["Prioritised and acted", "priorit|plan|break|focus|first"], ["Result", "result|deliver|outcome|finished|on time"]],
    "Use STAR: describe the pressure or ambiguity, how you clarified requirements with the stakeholder, prioritised the critical parts, communicated progress, and the result."],
  ["hr-teamwork", "How do you work with designers, testers and backend or frontend teammates to ship a feature?",
    [["Communication / sync", "communicat|meeting|standup|sync|discuss|slack"], ["Shared contract (API, design)", "api|contract|figma|design|spec|document"], ["Testing / QA collaboration", "test|qa|bug|review"], ["Delivery", "deliver|ship|release|deploy"]],
    "Agree the API contract and design early, keep regular syncs, share work-in-progress builds with QA, fix bugs fast and coordinate the release."],
  ["hr-why-hire", "Why should we hire you for this role?",
    [["Relevant skills", "react|node|mern|next|full stack|frontend|backend|skill"], ["Proof from experience/projects", "project|built|experience|deliver|company"], ["Attitude / value you add", "learn|ownership|team|quick|value|contribute"]],
    "Match your skills to the role, prove them with one or two projects you actually built, and close with the attitude you bring (ownership, fast learning, teamwork)."],

];

const LEAD: [string, string, [string, string][], string] = [
  "beh-mentor", "You led interns as a Project Team Lead. How did you assign work, review their code and make sure delivery was on time?",
  [["Assigned tasks by skill / broke work down", "assign|task|break|skill|strength"], ["Code reviews and guidance", "review|feedback|guide|mentor|pair|support"], ["Tracked progress / stand-ups", "track|stand up|standup|daily|progress|deadline"], ["Result: delivered on time", "on time|delivered|deadline|result"]],
  "Describe how you split the work by each intern's level, reviewed their pull requests with explanations, unblocked them, tracked progress daily and the on-time delivery that followed.",
];

export const TECH_BANK: Question[] = RAW.map(([id, topic, level, text, pts, model, seconds]) => ({
  id,
  topic,
  level,
  text,
  points: P(pts),
  model,
  ...(seconds ? { seconds } : {}),
}));

export const BEHAVIORAL_BANK: Question[] = BEHAVIORAL.map(([id, text, pts, model]) => ({
  id,
  topic: "behavioral",
  level: 1,
  text,
  points: P(pts),
  need: 3,
  model,
  seconds: 150,
}));

export const LEAD_QUESTION: Question = {
  id: LEAD[0],
  topic: "behavioral",
  level: 2,
  text: LEAD[1],
  points: P(LEAD[2]),
  need: 3,
  model: LEAD[3],
  seconds: 150,
};

export const PITFALLS: Record<string, Pitfall[]> = {
  "react-useeffect": [{ terms: ["runs before render", "before the render", "before rendering"], note: "useEffect runs AFTER render/commit, not before." }],
  "js-varletconst": [{ terms: ["const cannot be changed at all", "const objects cannot be changed", "const is immutable"], note: "const only blocks reassignment; objects/arrays in a const can still be mutated." }],
  "rest-put-patch": [{ terms: ["patch replaces", "put is partial", "put updates only"], note: "It is the other way round: PUT replaces the whole resource, PATCH is partial." }],
  "auth-bcrypt": [{ terms: ["encrypt the password", "decrypt the password", "decrypt"], note: "Passwords are hashed (one-way), never encrypted/decrypted." }],
  "node-single-thread": [{ terms: ["node is multi threaded", "node is multithreaded", "creates a thread per request"], note: "Node does not create a thread per request; JS runs on one thread with an event loop." }],
  "auth-jwt": [{ terms: ["jwt is encrypted", "token is encrypted"], note: "A standard JWT is signed, not encrypted: anyone can read the payload, so never put secrets in it." }],
  "git-merge-rebase": [{ terms: ["rebase keeps the history", "merge rewrites"], note: "Rebase rewrites commits; merge preserves history." }],
};
