<h1 align="center">OrgRAG</h1>

<p align="center">A knowledge assistant that answers from company documents, and only from those the person asking may open.</p>

<p align="center">
  <a href="https://github.com/HalimaElfilaliEchChafiq/Chatbot-Documentaire/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/HalimaElfilaliEchChafiq/Chatbot-Documentaire/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Coverage" src="https://img.shields.io/badge/line_coverage-92%25-0c5a50">
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-0c5a50"></a>
  <a href="docker-compose.yml"><img alt="Docker Compose" src="https://img.shields.io/badge/Docker-one_command-0c5a50"></a>
</p>

<p align="center">
  <img alt="The org chart shows which documents a person can open and why" src="docs/screenshots/access.png" width="860">
</p>

## Results at a glance

Measured on one laptop, with synthetic company documents in English. The ranges are 95 percent confidence intervals. OrgRAG was not tested in the cloud. The answer scores use the 4B language model of the graphics card setup. The default setup uses a smaller 2B model, whose answers were not scored. Other hardware or a larger model will give other speeds and scores, possibly better ones.

| Question                                              | OrgRAG           | Compared with                                                   |
| ----------------------------------------------------- | ---------------- | --------------------------------------------------------------- |
| Did a hostile search find a protected passage?        | 0 of 760         | 760 of 760 with the access rules switched off                   |
| Which share of the right documents is in the first 5? | 96% (87 to 99)   | Keywords 80%, embeddings 94%, both fused 91%                    |
| How high does the right document rank (MRR at 10)?    | 0.934            | Keywords 0.659, embeddings 0.838, both fused 0.747              |
| Do the cited passages support every statement?        | 96% (87 to 99)   | 54 answers, checked by a second language model                  |
| Does the assistant refuse when nothing is documented? | 100% (78 to 100) | 14 questions                                                    |
| Does it refuse when the person has no access?         | 100% (78 to 100) | 14 questions                                                    |
| Within which time do 95% of the answers begin?        | 0.77 s           | 4.20 s with 10 people asking at once, on a laptop graphics card |

Every number comes from a script in this repository. [docs/RESULTS.md](docs/RESULTS.md) lists the command, commit and hardware for each one. The answer rules were tuned on questions from the same set, so expect lower answer scores on new questions.

## What it does and why

Company knowledge sits in policies, reports, scans and meeting recordings, and access to it follows the hierarchy. An assistant that searches everything and filters afterwards can leak. OrgRAG puts the access rules inside the database search, so the language model never receives a passage that the person may not read. Every answer cites its sources, and the assistant declines when the documents hold no answer.

- **Access that follows the org chart:** Personal files stay with their owner, team files are open to the people above, corporate files to the people below.
- **Answers with exact sources:** A citation opens the PDF at the marked passage or the recording at the right second.
- **PDF, Word, PowerPoint, HTML, CSV, Markdown, images, audio and video:** Tables stay whole, scans are read, speech is transcribed.
- **An access explorer:** Select a person in the org chart and see each document they can open and where that right comes from.
- **View as another person:** Administrators can check the company through somebody else's eyes: read-only and logged.
- **Hybrid search:** BM25 and embeddings are fused, then a cross-encoder ranks the passages.
- **Refusals instead of guesses:** The assistant says when it found nothing, and does not reveal that a hidden document exists.
- **Local models:** With the default settings, no question and no document leaves the computer.

| Ask                                                                          | Access                                                                               |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| ![An answer with a source opened beside it](docs/screenshots/answer-pdf.png) | ![The org chart with the documents one person can open](docs/screenshots/access.png) |
| **Library**                                                                  | **Evaluation**                                                                       |
| ![The document library with scopes and status](docs/screenshots/library.png) | ![The evaluation page for administrators](docs/screenshots/admin-evaluation.png)     |

## Architecture

![A question goes from the web app through the API to PostgreSQL, which removes forbidden passages before the search, then to the reranker and the language model. A worker reads uploaded files in the background.](docs/images/architecture.png)

Blue arrows show the path of a question, grey arrows show background work, and the orange zone is where the access rules apply.

1. **Ask.** An employee asks a question in the web app. The API checks the sign-in token and queries the database as that person.
2. **Filter.** PostgreSQL knows each person's place in the org chart. It removes every passage the person may not read before the search starts.
3. **Search.** Hybrid search combines meaning and keywords, and the reranker puts the best passages first.
4. **Answer.** A local language model writes the answer with citations. The audit log records the request.
5. **Ingest.** In the background, a worker reads PDFs, scans, audio and video, and stores their passages in the same database.

The main decisions, each with the alternatives that were considered:

- [PostgreSQL decides access](docs/adr/0001-postgres-row-level-security.md), not the application code
- [One database](docs/adr/0002-one-database.md) for rules, vectors, keywords and jobs
- [Hybrid search with a reranker](docs/adr/0005-hybrid-search-with-reranking.md)
- [Refuse without evidence](docs/adr/0006-refuse-without-evidence.md)

More: [architecture](docs/ARCHITECTURE.md), [security](docs/SECURITY.md), [performance](docs/PERFORMANCE.md), [models and licences](docs/MODELS.md), [design](docs/DESIGN.md).

## Quick start

OrgRAG runs on an ordinary laptop. You need no graphics card, no API key and no account.

**1. Install the tools.**

- [Git](https://git-scm.com/downloads)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) for Windows or macOS, or [Docker Engine](https://docs.docker.com/engine/install/) with Compose 2.30 or later on Linux

Recommended: 16 GB of memory, with 10 GB available to Docker, and 30 GB of free disk space. The first start downloads about 11 GB: 5 GB of container images and 6 GB of models.

**2. Get the code.** On Windows, use PowerShell.

```sh
git clone https://github.com/HalimaElfilaliEchChafiq/Chatbot-Documentaire.git
cd Chatbot-Documentaire
```

**3. Create the settings file.** The default values work, so there is nothing to fill in.

```sh
cp .env.example .env
```

**4. Start everything.**

```sh
docker compose up --build --detach
docker compose logs --follow seed
```

The first start depends on your connection: 11 GB take about 30 minutes at 50 Mbit/s. After the download, the test laptop needed 6 minutes to build the images and to process the demo company on its processor. The demo company is part of the repository, so there is no data to fetch. The second command shows the progress and ends by itself after this line:

```text
The demo company is ready
```

**5. Open <http://localhost:3100>** and sign in. Every demo account has the password `northwind-demo`.

| Account                           | Role                               |
| --------------------------------- | ---------------------------------- |
| `daniel.okafor@northwind.example` | Controls engineer                  |
| `hannah.cole@northwind.example`   | Quality technician in another team |
| `priya.nair@northwind.example`    | Daniel's manager                   |
| `nora.quinn@northwind.example`    | Administrator                      |

**6. Take the tour.**

1. Sign in as Priya and ask: _When do we start replacing the grease in customer arms?_ Click the citation: the meeting recording opens at that sentence.
2. Open **Library** and upload a file of your own. Choose who may open it and watch the steps.
3. Sign out and sign in as Hannah. Ask the same question. The assistant declines, because the recording belongs to another team.
4. Sign in as Nora and open **Access**. Select Daniel to see his documents and the reason for each one.
5. Click **View as Daniel**, look around, then open **Admin** to find your visit in the **Audit log**.

Without a graphics card, an answer takes 3 to 11 seconds on the test laptop. A graphics card is optional and makes it faster.

**7. Stop or reset.**

```sh
docker compose down
```

`docker compose down --volumes` also deletes the documents, accounts and downloaded models.

## Optional: go faster with a graphics card

Skip this section if you have no NVIDIA card: the application works without one. If you have one, install a current [NVIDIA driver](https://www.nvidia.com/drivers). The project was tested with an 8 GB card. Docker Desktop on Windows needs its WSL 2 engine, which is the default. Linux needs the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html).

```sh
docker compose -f docker-compose.yml -f docker-compose.gpu.yml up --build --detach
```

On the test laptop (RTX 5060, 8 GB), the graphics card changes the speed as follows:

| Stage               |              Processor |          Graphics card |
| ------------------- | ---------------------: | ---------------------: |
| Reading PDFs        |  0.98 pages per second |  2.97 pages per second |
| Transcribing speech |    9.9 times real time |   47.1 times real time |
| Ranking passages    |         3.0 per second |       127.6 per second |
| Writing answers     | 16.4 tokens per second | 66.5 tokens per second |

## Optional: use another model or a cloud model

The language model is a setting. Change it in `.env`, then run the start command again. With the graphics card setup, write `ORGRAG_GPU_LLM_MODEL` instead of `ORGRAG_LLM_MODEL`.

**Another local model.** Take any chat model from the [Ollama library](https://ollama.com/library). The next start downloads it.

```sh
ORGRAG_LLM_MODEL=qwen3.5:9b
```

**A cloud model.** Use any service that offers the OpenAI chat completions protocol, including routers that give access to many models.

```sh
ORGRAG_LLM_PROVIDER=openai
ORGRAG_OPENAI_BASE_URL=https://api.example.com/v1
ORGRAG_OPENAI_API_KEY=your-key
ORGRAG_LLM_MODEL=name-of-the-model
```

The access rules stay the same: an answer uses only passages that the person asking may open. With a cloud model, those passages leave your computer, and so does one passage of every team and corporate document, to suggest questions. Search still runs locally.

**A service with another protocol.** Add a class with a `stream` method to [llm.py](services/api/orgrag/generation/llm.py) and select it in `create_model`.

## Develop without Docker for the application

The database, accounts and mail still run in Docker. You need [uv](https://docs.astral.sh/uv/getting-started/installation/), [Node.js 24](https://nodejs.org/en/download) and [pnpm](https://pnpm.io/installation).

| Task                   | Windows PowerShell       | macOS and Linux          |
| ---------------------- | ------------------------ | ------------------------ |
| Start the stack        | `./scripts/dev.ps1 -Dev` | `make dev`               |
| Run all checks         | `./scripts/test.ps1`     | `make test`              |
| Install the Git checks | `uvx pre-commit install` | `uvx pre-commit install` |

[CONTRIBUTING.md](CONTRIBUTING.md) explains how to run the web application and the API with live reload.

## Reproduce the results

The published figures come from the test laptop with its NVIDIA card. To repeat them on similar hardware, start the stack with `./scripts/dev.ps1 -Gpu -Dev`, install [Ollama](https://ollama.com/download) on the computer, then run:

```powershell
./scripts/reproduce.ps1
```

The access, search and answer figures alone need `./scripts/evaluate.ps1`, which takes 5 minutes on the test laptop. The full script evaluates access, search and answers, compares the models, measures speed and load, and writes [docs/RESULTS.md](docs/RESULTS.md) again. It downloads the candidate models first, and its total time has not been measured. The comparison needs a graphics card, so there is no processor-only version of the full run.

## If something goes wrong

| What you see                                                      | What to do                                                                                                                         |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `Cannot connect to the Docker daemon`                             | Start Docker Desktop and wait until it says that the engine is running.                                                            |
| Docker Desktop asks for WSL 2                                     | Run `wsl --install` in PowerShell as administrator, then restart the computer.                                                     |
| `port is already allocated`                                       | Change `ORGRAG_WEB_PORT` in `.env`, for example to `3200`, and start again.                                                        |
| A container stops with exit code 137                              | Docker ran out of memory. Give it at least 10 GB: on Windows in the file `.wslconfig`, on macOS under **Settings**, **Resources**. |
| The first start stops with a network error, or a download is slow | Run the start command again. It continues with the finished steps.                                                                 |
| The library shows documents as _Waiting_                          | The worker is still busy. `docker compose logs worker` shows what it is doing.                                                     |
| Answers are slow                                                  | Set `ORGRAG_RERANK_CANDIDATES=6` in `.env`, or use a graphics card.                                                                |
| PowerShell says that running scripts is disabled                  | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, then start the script again.                                            |
| The sign-in page rejects the password                             | The demo company is still loading. Wait for the line in step 4.                                                                    |

## Testing and quality

- **205 Python tests, 63 database tests and 53 interface tests** run on every push. They cover 92% of the lines and 84% of the branches of the Python package.
- **760 hostile searches** look for marked passages in documents of other teams. One hit fails the build.
- **Mutation testing** changes the core logic in small ways. The tests notice 646 of 708 of these changes.
- **Browser journeys** follow two teams and their manager through upload, search and refusal.
- **Interface checks** test every component state for accessibility and for visual changes.

Run the checks with `./scripts/test.ps1` or `make test`.

## Project structure

```text
apps/web          Interface (Next.js, TypeScript)
apps/e2e          Browser journeys and component checks
services/api      API, worker, retrieval, answers, evaluation (Python)
db                Schema, access rules, search and their tests (SQL)
corpus            The fictional company Northwind Robotics
evaluation        Questions with known answers
reports           Raw measurements, written locally by the scripts
docs              Architecture, security, performance, decisions
scripts           Start, test, measure
```

## Known limits

- The questions and documents are synthetic and in English. Results on real company documents will differ.
- The small local language model can still state something its sources do not support: 4% of the test answers did. In 16% of the test questions, the answer was incomplete, wrong or an unnecessary refusal. Open the citation before you rely on an answer.
- With 10 people asking at once, 95% of the answers begin within 4.20 s. The test laptop writes two answers at a time.
- One API process holds the rate limits in memory. Several processes would need a shared counter.
- Files are not encrypted by the application. Use an encrypted disk for real documents.

## Credits

- Built on [MakerKit's open-source Next.js Supabase Lite starter (MIT)](https://github.com/makerkit/next-supabase-saas-kit-turbo-lite).
- [Docling](https://github.com/docling-project/docling), [faster-whisper](https://github.com/SYSTRAN/faster-whisper), [pgvector](https://github.com/pgvector/pgvector), [Ollama](https://ollama.com) and [Supabase Auth](https://github.com/supabase/auth) do the heavy work.
- Northwind Robotics, its people and its documents are fictional. The voices are synthetic.

## Licence

[MIT](LICENSE). Author: Halima Elfilali Ech-Chafiq.
