// Two screens for the demo: the household phone (/#phone) and the market (/#market). See docs/TECHNICAL.md.
export default function App() {
  const screen = window.location.hash === '#market' ? 'market' : 'phone'
  return (
    <main>
      <h1>Adil</h1>
      <p>{screen === 'market' ? 'Market screen: not built yet' : 'Phone screen: not built yet'}</p>
    </main>
  )
}
