/** Shown when a screen could not be loaded, most often because the connection dropped or the app was updated. */
export function Crash() {
  return (
    <div className="empty" role="alert">
      <p>This page did not load. Check your internet, then reload.</p>
      <button className="button" onClick={() => location.reload()}>Reload</button>
    </div>
  )
}
