import { createContext, useContext, useState, type ReactNode } from 'react'
import type { ClinicProfileDto } from '@shared/types'

export interface PrintJob {
  title: string
  patientName: string
  clinic: ClinicProfileDto
  meta: string[]
  sections: { heading: string; text: string }[]
  table?: { columns: string[]; rows: string[][] }
}

const PrintContext = createContext<((job: PrintJob) => void) | null>(null)

export function PrintProvider({ children }: { children: ReactNode }) {
  const [job, setJob] = useState<PrintJob | null>(null)

  const printDocument = (next: PrintJob) => {
    setJob(next)
    window.setTimeout(() => {
      document.body.classList.add('cabinet-print')
      window.print()
      document.body.classList.remove('cabinet-print')
    }, 40)
  }

  return (
    <PrintContext.Provider value={printDocument}>
      {children}
      {job ? (
        <article data-print-root className="bg-white text-black">
          <header className="border-b border-black pb-4">
            <h1 className="text-xl font-semibold">{job.clinic.name}</h1>
            {job.clinic.doctorName ? <p>{job.clinic.doctorName}</p> : null}
            {job.clinic.specialty ? <p>{job.clinic.specialty}</p> : null}
            {job.clinic.address ? <p>{job.clinic.address}</p> : null}
            {job.clinic.phone ? <p>{job.clinic.phone}</p> : null}
            {job.clinic.taxId ? <p>{job.clinic.taxId}</p> : null}
          </header>
          <h2 className="mt-6 text-lg font-semibold">{job.title}</h2>
          <p className="mt-2 font-medium">{job.patientName}</p>
          {job.meta.map((line) => (
            <p key={line}>{line}</p>
          ))}
          {job.sections.map((section) => (
            <section key={section.heading} className="mt-4">
              <h3 className="font-semibold">{section.heading}</h3>
              <p className="whitespace-pre-wrap">{section.text}</p>
            </section>
          ))}
          {job.table && job.table.rows.length > 0 ? (
            <table className="mt-4 w-full border-collapse text-sm">
              <thead>
                <tr>
                  {job.table.columns.map((column) => (
                    <th key={column} className="border border-black px-2 py-1 text-left">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {job.table.rows.map((row, rowIndex) => (
                  <tr key={row.join('|') + String(rowIndex)}>
                    {row.map((cell, cellIndex) => (
                      <td key={`${rowIndex}-${cellIndex}`} className="border border-black px-2 py-1">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          {job.clinic.footerNote ? <p className="mt-8 text-sm">{job.clinic.footerNote}</p> : null}
          <p className="mt-10">Signature</p>
        </article>
      ) : null}
    </PrintContext.Provider>
  )
}

export function usePrintDocument(): (job: PrintJob) => void {
  const printDocument = useContext(PrintContext)
  if (!printDocument) {
    throw new Error('Impression indisponible.')
  }

  return printDocument
}
