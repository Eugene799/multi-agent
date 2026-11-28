import type { Metadata } from "next";

import { DeploymentForm } from "@/components/deployment-form";
import { PageHeader, Section } from "@/components/ui";
import { defaultSettings, type DeploymentSettings } from "@/config/settings";
import { hasConnection } from "@/config/env";
import { listRecentDeployments } from "@/server/repositories/deployments";
import { readSettings } from "@/server/repositories/settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Deployment settings" };

export default async function DeploymentSettingsPage() {
  let settings: DeploymentSettings = defaultSettings("deployment");
  let updatedAt: string | null = null;
  let warning: string | null = null;
  let deployments: Awaited<ReturnType<typeof listRecentDeployments>> = [];

  try {
    const stored = await readSettings("deployment");
    settings = stored.value;
    updatedAt = stored.updatedAt;
    deployments = await listRecentDeployments(8);
  } catch (error) {
    console.error("[settings/deployment] read failed", error);
    warning = "Stored settings could not be read. Defaults are shown; saving needs the database.";
  }

  const connections = [
    { label: "GitHub", ready: hasConnection("github"), env: "GITHUB_TOKEN" },
    { label: "Container host", ready: true, env: "docker compose up -d" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="CONFIGURE · DEPLOYMENT · ONE ACTION PER RELEASE"
        title="Where a finished build ships."
        intro="Target, branch and auto-deploy intent are stored per workspace. The deployer ships a finished build to Docker or to a GitHub branch from its workspace page; nothing is pushed from here."
      />

      {warning ? (
        <div className="border-l-2 border-warn bg-[#e7c65c0f] px-4 py-2 text-xs text-warn">{warning}</div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <DeploymentForm initial={settings} updatedAt={updatedAt} />

          <div className="mt-4">
            <Section title="Recent deploys" code="OPS · 01" bodyClassName="p-4">
              {deployments.length === 0 ? (
                <p className="text-xs text-faint">
                  Nothing has shipped yet. A complete build deploys from its workspace.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {deployments.map((deployment) => (
                    <li key={deployment.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-2xs">
                      <span
                        className={
                          deployment.status === "live"
                            ? "badge badge-success"
                            : deployment.status === "failed"
                              ? "badge badge-danger"
                              : "badge badge-warn"
                        }
                      >
                        {deployment.status}
                      </span>
                      <span className="label-mono text-text">{deployment.target}</span>
                      <a className="link font-mono" href={`/build/${deployment.runId}`}>
                        run {deployment.runId.slice(0, 8)}
                      </a>
                      <span className="text-muted">
                        {deployment.artifactCount} file(s) · {deployment.bytes} bytes
                      </span>
                      {deployment.commitSha ? (
                        <span className="font-mono text-accent">
                          {deployment.commitSha.slice(0, 8)}
                        </span>
                      ) : null}
                      {deployment.url ? (
                        <a className="link" href={deployment.url} target="_blank" rel="noreferrer">
                          {deployment.url}
                        </a>
                      ) : null}
                      <span className="ml-auto num text-faint">
                        {deployment.createdAt.replace("T", " ").slice(0, 16)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>
        </div>

        <aside className="space-y-4 xl:col-span-4">
          <Section title="Connections" code="SEC · 02" bodyClassName="p-4">
            <ul className="space-y-2">
              {connections.map((connection) => (
                <li key={connection.label} className="flex items-center justify-between gap-3">
                  <span className="text-sm text-muted">{connection.label}</span>
                  <span
                    className={connection.ready ? "badge badge-accent" : "badge badge-warn"}
                  >
                    {connection.ready ? "connected" : "not connected"}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 border-t border-border pt-2 text-2xs leading-relaxed text-faint">
              Tokens come from the vault as environment variables. Self-hosted targets need no
              provider token: the image is built and run with <code>docker compose up -d</code>, as
              described in <code>docs/DEPLOY.md</code>.
            </p>
          </Section>

          <Section title="Deploy contract" code="STD · 05" bodyClassName="p-4">
            <ul className="space-y-2 text-2xs leading-relaxed text-muted">
              <li>Only a complete run with a green test report is deployable.</li>
              <li>A deploy is an explicit action, never a side effect of planning.</li>
              <li>Production deploys name the commit and the run that produced it.</li>
            </ul>
          </Section>
        </aside>
      </div>
    </div>
  );
}
