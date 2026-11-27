import type { Metadata } from "next";

import { DeploymentForm } from "@/components/deployment-form";
import { PageHeader, Section } from "@/components/ui";
import { defaultSettings, type DeploymentSettings } from "@/config/settings";
import { hasConnection } from "@/config/env";
import { readSettings } from "@/server/repositories/settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Deployment settings" };

export default async function DeploymentSettingsPage() {
  let settings: DeploymentSettings = defaultSettings("deployment");
  let updatedAt: string | null = null;
  let warning: string | null = null;

  try {
    const stored = await readSettings("deployment");
    settings = stored.value;
    updatedAt = stored.updatedAt;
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
        eyebrow="CONFIGURE · DEPLOYMENT · NO PUSH FROM THIS PAGE"
        title="Where a finished build ships."
        intro="Target, branch and auto-deploy intent are stored per workspace. The deployer reads them in Phase 4; this page never pushes, merges or spends credits."
      />

      {warning ? (
        <div className="border-l-2 border-warn bg-[#e7c65c0f] px-4 py-2 text-xs text-warn">{warning}</div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <DeploymentForm initial={settings} updatedAt={updatedAt} />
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
