import React from 'react';
import { ArrowRight, MapPin, ShieldCheck, Smartphone } from 'lucide-react';

export default function PortalHome() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          <a
            href="/"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            SadakSetu
          </a>

          <nav aria-label="Primary sections" className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="/app" className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-900">
              Public App
            </a>
            <a href="/dashboard" className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-900">
              Department Dashboard
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <a
              href="/app"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <span>Open Public App</span>
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-blue-700">
            India Road Safety &amp; Waterlogging Platform
          </p>
          <h1 className="mt-2 text-3xl sm:text-4xl font-bold text-slate-900 text-balance">
            Choose your SadakSetu portal
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
            The citizen reporting mobile app and the Road Safety Department operations web application run as separate applications with independent login credentials.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 items-stretch">
          <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 sm:p-7">
            <div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-700 border border-blue-100">
                <Smartphone className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-xl font-bold text-slate-900">
                Public Mobile App
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                For residents to report potholes, damaged roads, waterlogging, broken manholes, or obstructions, inspect nearby reports, and track repair progress.
              </p>
              <p className="mt-3 text-xs text-slate-500">
                Route: <span className="font-mono text-slate-700">/app</span> · Resident sign-in &amp; registration
              </p>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100">
              <a
                href="/app"
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
              >
                <span>Open Public Mobile App</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </section>

          <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-900 p-6 sm:p-7 text-white">
            <div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-800 text-blue-300 border border-slate-700">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-xl font-bold text-white">
                Department Web Dashboard
              </h2>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                For authorized Road Safety Department teams to triage reports, inspect coordinates on Google Maps, dispatch repair units, and manage internal notes.
              </p>
              <p className="mt-3 text-xs text-slate-400 flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-blue-300 shrink-0" aria-hidden="true" />
                <span>
                  Route: <span className="font-mono text-slate-200">/dashboard</span> · Invite-only staff access
                </span>
              </p>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-800">
              <a
                href="/dashboard"
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-100"
              >
                <span>Open Department Web Dashboard</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
