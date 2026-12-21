import React from 'react';
import { ArrowLeft, Download, ExternalLink, FileSpreadsheet, FileText, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';

interface DocItem {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  pages: string;
  highlights: string[];
  pdfUrl: string;
  docxUrl: string;
  pdfSize: string;
  docxSize: string;
}

const DOCUMENTS: DocItem[] = [
  {
    id: 'deployment-access',
    badge: 'Document 1 — Access Sheet',
    title: 'Project Deployment and Access Details',
    subtitle: 'MULTI-RESTAURANT DIGITAL MENU MANAGEMENT SYSTEM · Group 9',
    pages: '2 pages',
    highlights: [
      'Group 9 table (Roll Nos. 37, 38, 39, 43)',
      'Project overview with IMPLEMENTED vs PLANNED labels',
      'AWS Sydney (ap-southeast-2) server & deployment table',
      'Administrator access & Restaurant Owner login placeholders',
      'Public customer menu URLs & Important Notes checklist',
    ],
    pdfUrl: '/downloads/Multi_Restaurant_Digital_Menu_Deployment_and_Access_Details.pdf',
    docxUrl: '/downloads/Multi_Restaurant_Digital_Menu_Deployment_and_Access_Details.docx',
    pdfSize: '71 KB',
    docxSize: '29 KB',
  },
  {
    id: 'semester-report',
    badge: 'Document 2 — Technical Report',
    title: 'Semester Project Report',
    subtitle: 'Cloud-Based Multi-Restaurant Digital Menu Management and Display System',
    pages: '11 pages',
    highlights: [
      'Cover page, Table of Contents & Executive Summary',
      'System Requirements & verified Technology Stack',
      'Custom Cloud Architecture & 13-collection ER diagrams',
      'Verified /api/v1/* REST API & 21/21 passing Vitest suite',
      '8 framed screenshot placeholders + Challenges & Future Work',
    ],
    pdfUrl: '/downloads/Multi_Restaurant_Digital_Menu_Semester_Project_Report.pdf',
    docxUrl: '/downloads/Multi_Restaurant_Digital_Menu_Semester_Project_Report.docx',
    pdfSize: '488 KB',
    docxSize: '386 KB',
  },
];

export function DocumentsPage() {
  return (
    <div className="min-h-screen bg-[#F4F7FB] text-[#1E293B]">
      <header className="bg-[#0F2D59] text-white border-b-4 border-[#2563EB]">
        <div className="max-w-5xl mx-auto px-6 py-8 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <span className="text-xs font-semibold tracking-widest uppercase text-blue-200">
              Cloud Computing · Group 9 · AWS Sydney (ap-southeast-2)
            </span>
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-100 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to App
            </Link>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Multi-Restaurant Digital Menu Management System
          </h1>
          <p className="text-sm text-blue-100 max-w-2xl">
            Two separate university documentation files — each provided as both an editable Word
            document (.docx) and a print-ready PDF (.pdf).
          </p>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-10 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {DOCUMENTS.map((doc) => (
            <section
              key={doc.id}
              className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col"
            >
              <div className="bg-[#EFF6FF] border-b border-blue-100 px-6 py-5">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
                    {doc.badge}
                  </span>
                  <span className="text-xs font-medium text-slate-500">{doc.pages}</span>
                </div>
                <h2 className="text-lg font-bold text-[#0F2D59]">{doc.title}</h2>
                <p className="text-xs text-slate-600 mt-1">{doc.subtitle}</p>
              </div>

              <div className="p-6 flex-1 flex flex-col justify-between gap-6">
                <ul className="space-y-2 text-sm text-slate-700">
                  {doc.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#2563EB] shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <a
                    href={doc.pdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full inline-flex items-center justify-between px-4 py-2.5 rounded-lg bg-[#0F2D59] hover:bg-[#163B73] text-white text-sm font-medium transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      <FileText className="w-4 h-4" />
                      View / Download PDF
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs text-blue-200">
                      {doc.pdfSize}
                      <ExternalLink className="w-3.5 h-3.5" />
                    </span>
                  </a>

                  <a
                    href={doc.docxUrl}
                    download
                    className="w-full inline-flex items-center justify-between px-4 py-2.5 rounded-lg bg-white hover:bg-[#EFF6FF] text-[#0F2D59] border border-[#93C5FD] text-sm font-medium transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      <FileSpreadsheet className="w-4 h-4 text-[#2563EB]" />
                      Download Editable Word (.docx)
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                      {doc.docxSize}
                      <Download className="w-3.5 h-3.5" />
                    </span>
                  </a>
                </div>
              </div>
            </section>
          ))}
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-4 flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-amber-900 leading-relaxed">
            <strong className="font-semibold">Before final submission:</strong> Open the editable{' '}
            <code className="font-mono bg-amber-100 px-1 rounded">.docx</code> files to fill in
            bracketed placeholders (server IP, application URL, admin/owner login credentials,
            instructor name, submission date, and your own AWS/app screenshots). No plaintext
            passwords or fabricated server details are included.
          </div>
        </div>
      </main>
    </div>
  );
}
