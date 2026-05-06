import './globals.css';

export const metadata = {
  title: 'World Cup Pool 2026',
  description: 'Private World Cup bracket pool',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
