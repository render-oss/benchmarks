# Render sandbox benchmarks · December 7, 2026

All 400 Render sandboxes in four 100-concurrent startup bursts reached their first successful Node command. The largest difference between bursts was in runtime-snapshot startup. In the first burst, 16 of 100 starts took 22 seconds. In the repeat, all 100 finished within 2.23 seconds. The image path finished within 2.61 seconds in both bursts.

The December smoke suite exercised 23 ComputeSDK sandbox benchmark definitions and the separate scale lifecycle. All five snapshot workloads preserved their expected data. The DAX build completed in 80.64 s on 8 vCPU / 16 GiB. Four workloads had qualified outcomes: OS capabilities passed 26 of 40 checks, explicit same-sandbox resume and volumes went unverified, and the OpenCode model call failed twice.

## Time to first command

Time to interactive (TTI) runs from the start of sandbox creation through a successful `node -v`. The adapter sends the command as soon as create returns and waits for the exit event. Teardown follows the timing window. The p95 and p99 below follow the repository’s legacy summary, which trims the fastest and slowest 5% before calculating percentiles. The slowest time and count over the threshold use every start. The image and runtime snapshot both used Node 26. The runs used separate bursts for each startup path. [Benchmark definition](https://github.com/render-oss/benchmarks/blob/d13ae42/benchmarks/sandbox/tti.bench.ts) · [Render adapter](https://github.com/render-oss/benchmarks/blob/d13ae42/benchmarks/sandbox/render-tti.ts) · [Per-start timings](startup-samples.csv)

| December 7 burst · 100 starts each | Median | p95 | p99 | Slowest | Starts ≥20 s |
|---|---:|---:|---:|---:|---:|
| Image, first | 1.86 s | 2.35 s | 2.44 s | 2.49 s | 0 |
| Runtime snapshot, first | 1.97 s | 22.11 s | 22.14 s | 22.30 s | 16 |
| Image, repeat | 1.95 s | 2.49 s | 2.55 s | 2.61 s | 0 |
| Runtime snapshot, repeat | 1.59 s | 2.14 s | 2.16 s | 2.23 s | 0 |

For the 16 slow snapshot starts, create returned in 0.62–0.71 s and the first command round trip took 21.36–21.59 s. Render recorded readiness for all 16 in the same second, about 20 seconds after creation. The other 84 had already reached provider creation success. The available events locate the delay before readiness. They leave open how much time elapsed waiting for host assignment versus restoring the VM on that host.

### November comparison at matching concurrency

Each row summarizes three concurrent starts per source using the direct-exec adapter. On the December 7 repeat, the median image start took 409 ms longer than on November 22 (+50%), and the median runtime snapshot restore took 194 ms longer (+29%). All six repeat starts succeeded and cleanup left zero active sandboxes from the run. The first December smoke burst included a 28.68 s snapshot start. Three samples per path give little information about how often that delay occurs.

| Run | Image median | Image range | Runtime snapshot median | Runtime snapshot range |
|---|---:|---:|---:|---:|
| Nov 22 | 0.820 s | 0.803–0.909 s | 0.672 s | 0.670–0.699 s |
| Dec 7, first smoke burst | 1.304 s | 1.289–1.381 s | 1.085 s | 1.083–28.683 s |
| Dec 7, repeat (`smoke-repeat` in CSV) | 1.229 s | 1.146–1.313 s | 0.866 s | 0.836–0.878 s |

From November to the December repeat, median create-call latency fell from 218 to 196 ms for image starts and from 231 to 186 ms for snapshot restores. Median first-command latency rose from 598 to 1,029 ms for images and from 445 to 680 ms for snapshots. The repeat used the Render-only harness at commit `d13ae42`, with `@renderinc/sdk` 1.14.0. [Per-start timings](startup-samples.csv)

The November adapter experiment also compared an explicit readiness poll with direct exec in four paired trials per source. Direct exec reduced median TTI from 968 to 771 ms for the image and from 1,019 to 600 ms for the runtime snapshot. December used direct exec throughout. The December three-concurrent repeat and the 100-concurrent bursts used Render SDK 1.14.0.

## Snapshot creation and restore

Each row represents one fixture. Request time ends when the creation request returns. Ready wait measures the remaining time until the snapshot is usable. Restore measures creation of a sandbox from that snapshot through running status. Verification follows restore. All times are milliseconds.

| Workload | Dec 7 request | Dec 7 ready wait | Dec 7 restore | Nov 22 restore | December verification |
|---|---:|---:|---:|---:|---|
| Runtime snapshot | 108 | 6,217 | 1,085 | 644 | Marker recovered and source remained usable |
| Heavy runtime snapshot | 119 | 8,309 | 527 | 649 | 129 files and 64 MiB of live process memory preserved |
| Runtime fan-out | 106 | 4,201 | 575 median | 599 median | 3/3 copies verified, 540–586 ms per restore |
| Runtime fidelity | 128 | 6,309 | 541 | 637 | 9/9 checks, including tmpfs, process survival, and write/delete isolation |
| Filesystem snapshot | 131 | 2,091 | 1,202 | 653 | 11 files verified byte-for-byte, 1,024,035 bytes total |

## DAX developer build

One cold build per date completed all seven phases on 8 vCPU / 16 GiB, using Bun 1.3.14 and OpenCode revision `08fb4737`. December took 12.67 s longer. Typechecking accounted for 10.97 s of that increase. A December attempt on 16 vCPU / 32 GiB stopped at creation because the workspace rejected that plan, so the larger size has no build timing. [DAX definition](../../benchmarks/sandbox/dax.bench.ts)

| Phase | Nov 22 | Dec 7 |
|---|---:|---:|
| Prepare, clear cache, download and unpack Bun, and clone | 8.12 s combined | 9.82 s combined |
| Install | 12.00 s | 12.61 s |
| Typecheck | 40.94 s | 51.91 s |
| **Total workload** | **67.97 s** | **80.64 s** |

The total includes time between measured phases.

## Published provider comparisons

ComputeSDK’s December 4 leaderboards provide external reference points. Render ran from a laptop against Oregon on December 7. Runner location, sandbox size, startup source, and run conditions differ across providers. The Render measurements appear here as local results. [ComputeSDK burst TTI](https://www.computesdk.com/benchmarks/sandboxes/burst-tti) · [ComputeSDK DAX](https://www.computesdk.com/benchmarks/sandboxes/dax)

| Top five by published startup composite score | Median TTI | p95 | Score |
|---|---:|---:|---:|
| Isorun | 0.11 s | 0.12 s | 98.8 |
| Promigence | 0.11 s | 0.17 s | 98.6 |
| Arker | 0.26 s | 0.27 s | 97.3 |
| Blaxel | 0.37 s | 0.41 s | 96.2 |
| SFCompute | 0.36 s | 0.53 s | 95.7 |

The four providers also tracked in November and the local Render measurements are shown below. The five fastest published DAX totals were Isorun (36.59 s), Promigence (38.23 s), SFCompute (39.88 s), Styne (40.67 s), and Daytona (42.56 s).

| Provider | Median startup | DAX total |
|---|---:|---:|
| Vercel | 0.47 s | 116.24 s |
| Modal | 0.66 s | 48.22 s |
| E2B | 1.17 s | 77.42 s |
| Daytona | 1.35 s | 42.56 s |
| Render, local | Snapshot 1.97 / 1.59 s and image 1.86 / 1.95 s (first / repeat) | 80.64 s |

## Other workload results

| Workload | December 7 outcome |
|---|---|
| OCI startup | Ubuntu 24.04 started in 1.628 s after 17.346 s of image preparation. |
| CPU sizing | Multi-core throughput was 1,556 / 2,718 / 6,007 / 12,014 MB/s on 1 / 2 / 4 / 8 vCPU. |
| CPU burst | Burst throughput reached 1.24× baseline. |
| Root filesystem | 5/5 POSIX checks passed. Sequential write reached 640 MB/s and read reached 9,004 MB/s. |
| Filesystem API | A verified 1 MiB write/read/delete cycle took 1.071 s. |
| Filesystem I/O | SQLite took 1.56 s in the default profile, 0.64 s in the fsync profile, and 7.47 s in the large profile. |
| Burst survival | 3/3 ready and alive after three seconds idle. Median TTI was 1.611 s. |
| 1,000-sandbox burst definition | Exercised at three sandboxes. All three survived, with median TTI of 1.591 s. |
| Scale lifecycle | Three sandboxes passed both command checks across the coordinated hold and teardown. |
| Reliability | One create/probe/destroy cycle passed. Creation took 1.167 s and the command took 0.343 s. |
| Soak | All nine integrity checks passed during a 45 s shift, with zero corrupt ticks or restarts. |
| CRIU | 11/11 checkpoint and restore checks passed. |
| OS capabilities | 26/40 checks passed on the base image. The Docker preflight found neither iptables nor nftables for NAT. |
| CI capabilities | 17/17 checks passed on 8 vCPU / 16 GiB. |
| Same-sandbox pause/resume | The adapter exposed a snapshot artifact. The smoke test could not verify explicit resume of the same sandbox. |
| Volumes | ComputeSDK’s Render adapter lacked the volume operation required by this test. |
| OpenCode | Installation succeeded. The model call returned a server error on both attempts. |

## Run settings and reproduction

The smoke sweep used live Render sandboxes, usually 1 vCPU / 2 GiB with the official `node:26` image. The CPU sweep paired 1/2/4/8 vCPU with 2/4/8/16 GiB. CI and DAX used 8 vCPU / 16 GiB. The heavy snapshot fixture used 64 MiB each of disk and process memory. Fan-out and smoke bursts used three sandboxes. Snapshot downtime and burst idle time were three seconds. Most workloads had one measured iteration per phase, with up to three independent workloads running at once. The two startup paths ran separately. The non-DAX cleanup audit found zero active sandboxes or snapshots created by that sweep remaining. Each 100-way burst also finished with zero active sandboxes bearing its run label.

To repeat startup from the fork, check out commit `d13ae42`, install workspace dependencies, build the runner, and select `@renderinc/sdk@1.14.0` for the 100-concurrent profile. Supply `RENDER_API_KEY`, `RENDER_WORKSPACE_ID`, and `RENDER_SANDBOX_GROUP_ID`. For image starts, set `RENDER_SANDBOX_IMAGE_ID` to the imported Node 26 image and leave `RENDER_SANDBOX_SNAPSHOT_ID` unset in both the environment and the benchmark dotenv file. For snapshot starts, set the latter to a ready **runtime** snapshot of that image. Run the command once per source. The dry-run flag keeps reporting local while the runner creates real sandboxes.

```sh
pnpm exec tsx packages/benchsdk-runner/dist/bin.js run benchmarks/sandbox/tti.bench.ts \
  --provider render --iterations 100 --concurrency 100 --dry-run
```

Use `--iterations 3 --concurrency 3` for the November-matched startup profile. The broader smoke sweep used a local Render harness for the [sandbox workloads](../../benchmarks/stealth/sandbox), [OpenCode workload](../../benchmarks/reliability/sandbox-opencode.bench.ts), and [scale lifecycle](../../benchmarks/scale). The sample CSV contains one row per measured startup across both dates, including create and first-command timings.
