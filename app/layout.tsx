import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Ledger — Personal Expense, EMI Guard & Purchase Guide',
  description:
    'Track daily & personal expenses, guard upcoming EMIs (with Paid By tracking), and check if you can safely afford future purchases before buying.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
