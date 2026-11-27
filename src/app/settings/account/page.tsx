import type { Metadata } from "next";

import { AccountForm } from "@/components/account-form";
import { PageHeader, Section, Stat } from "@/components/ui";
import { APP } from "@/config/app";
import { defaultSettings, type AccountSettings } from "@/config/settings";
import { getRunStats } from "@/server/repositories/runs";
import { readSettings } from "@/server/repositories/settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Account settings" };

export default async function AccountSettingsPage() {
  let settings: AccountSettings = defaultSettings("account");
  let updatedAt: string | null = null;
  let warning: string | null = null;
  let runCount = 0;
  let complete = 0;

  try {
    const stored = await readSettings("account");
    settings = stored.value;
    updatedAt = stored.updatedAt;
  } catch (error) {
    console.error("[settings/account] read failed", error);
    warning = "Stored profile could not be read. Defaults are shown; saving needs the database.";
  }

  try {
    const stats = await getRunStats();
    runCount = stats.total;
    complete = stats.complete;
  } catch {
    runCount = 0;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`CONFIGURE · ACCOUNT · ${APP.name.toUpperCase()} ${APP.version}`}
        title="Account settings for this workspace."
        intro="Hexade runs single-tenant in Phase 1: one workspace, one operator, no accounts or billing. This profile labels your builds and sets the timezone for local times."
      />

      {warning ? (
        <div className="border-l-2 border-warn bg-[#e7c65c0f] px-4 py-2 text-xs text-warn">{warning}</div>
      ) : null}

      <section aria-label="Workspace counts" className="panel">
        <div className="grid grid-cols-2 gap-y-3 p-4 sm:grid-cols-4">
          <Stat label="Workspace" value={settings.workspaceName} />
          <Stat label="Builds" value={String(runCount)} />
          <Stat label="Complete" value={String(complete)} tone="accent" />
          <Stat label="Auth" value="None" hint="single-tenant Phase 1" />
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <AccountForm initial={settings} updatedAt={updatedAt} />
        </div>

        <aside className="space-y-4 xl:col-span-4">
          <Section title="Session" code="SEC · 03" bodyClassName="p-4">
            <ul className="space-y-2 text-xs">
              <li className="flex items-center justify-between gap-3">
                <span className="text-muted">Sign-in</span>
                <span className="badge">not required</span>
              </li>
              <li className="flex items-center justify-between gap-3">
                <span className="text-muted">Role</span>
                <span className="badge badge-accent">owner</span>
              </li>
              <li className="flex items-center justify-between gap-3">
                <span className="text-muted">Billing</span>
                <span className="badge">not connected</span>
              </li>
            </ul>
            <p className="mt-3 border-t border-border pt-2 text-2xs leading-relaxed text-faint">
              Payments are intentionally absent. No provider is called from this page.
            </p>
          </Section>

          <Section title="Data" code="SEC · 04" bodyClassName="p-4">
            <p className="text-2xs leading-relaxed text-muted">
              Runs, plans and settings live in Postgres. Deleting a workspace or exporting data is
              deliberately not exposed yet; that belongs with the account phase where it can be
              done safely.
            </p>
            <a href="/runs" className="link-underline mt-3 inline-block text-2xs text-muted">
              Review build history
            </a>
          </Section>
        </aside>
      </div>
    </div>
  );
}
