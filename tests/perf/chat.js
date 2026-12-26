// Ten people of the demo company ask questions at the same time.
// Run with scripts/bench.ps1, which stores the summary in reports/.
import { check, sleep } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { Rate, Trend } from 'k6/metrics';

const AUTH = __ENV.AUTH_URL || 'http://auth:9999';
const API = __ENV.API_URL || 'http://api:8000';
const PASSWORD = __ENV.DEMO_PASSWORD || 'northwind-demo';
const PEOPLE = JSON.parse(open('../../corpus/people.json')).map(({ name }) =>
  name.toLowerCase().replace(' ', '.'),
);
const QUESTIONS = JSON.parse(open('../../evaluation/gold.json'))
  .filter(({ kind }) => kind === 'direct' || kind === 'paraphrased')
  .map(({ question }) => question);
const USERS = 10;

const firstToken = new Trend('first_token_s');
const complete = new Trend('answer_s');
const library = new Trend('library_ms', true);
const failures = new Rate('failures');

export const options = {
  scenarios: {
    chat: { executor: 'constant-vus', vus: USERS, duration: __ENV.DURATION || '75s', gracefulStop: '30s' },
  },
  summaryTrendStats: ['count', 'med', 'p(95)', 'p(99)', 'max'],
  thresholds: { failures: ['rate<0.01'] },
};

export function setup() {
  return PEOPLE.slice(0, USERS).map((name) => {
    const response = http.post(
      `${AUTH}/token?grant_type=password`,
      JSON.stringify({ email: `${name}@northwind.example`, password: PASSWORD }),
      { headers: { 'Content-Type': 'application/json' } },
    );
    if (response.status !== 200) throw new Error(`Sign-in failed for ${name}: ${response.status}`);
    return response.json('access_token');
  });
}

export default function (tokens) {
  const headers = {
    Authorization: `Bearer ${tokens[exec.vu.idInTest - 1]}`,
    'Content-Type': 'application/json',
  };
  const documents = http.get(`${API}/v1/documents`, { headers });
  library.add(documents.timings.duration);

  const position = (exec.vu.idInTest * 7 + exec.vu.iterationInScenario) % QUESTIONS.length;
  const response = http.post(`${API}/v1/chat`, JSON.stringify({ question: QUESTIONS[position] }), {
    headers,
    timeout: '120s',
  });
  const event = /event: done\r?\ndata: (.*)/.exec(response.body || '');
  const succeeded = check(response, { 'answer completed': () => documents.status === 200 && event !== null });
  failures.add(!succeeded);
  if (!succeeded) {
    console.error(
      `library: ${documents.status} ${documents.error}, chat: ${response.status} ${response.error}`,
    );
  }
  if (event) {
    const { timings } = JSON.parse(event[1]);
    if (timings.first_token_s) firstToken.add(timings.first_token_s);
    complete.add(timings.total_s);
  }
  // Reading time: people do not ask the next question the moment an answer ends.
  sleep(5 + Math.random() * 10);
}

export function handleSummary(data) {
  const values = (name) => (data.metrics[name] ? data.metrics[name].values : null);
  const result = {
    users: USERS,
    first_token_s: values('first_token_s'),
    answer_s: values('answer_s'),
    library_ms: values('library_ms'),
    failures: values('failures'),
  };
  return {
    [__ENV.OUTPUT || '/results/chat.json']: JSON.stringify(result, null, 2),
    stdout: `${JSON.stringify(result)}\n`,
  };
}
