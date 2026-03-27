import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'Flux — Speed Reader',
  description: 'Read faster. Learn better. Stay focused.',
  icons: {
    icon: '/flux-logo.png',
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className="dark">
      <body className={`${inter.className} bg-[#000000] text-[#F5F5F5] antialiased`}>{children}</body>
    </html>
  )
}

