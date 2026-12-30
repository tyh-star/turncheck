import { Component, type ReactNode } from 'react'
import { Button } from './basics'

/** Without it, one error while a page is drawn would leave the whole window empty. */
export class Safety extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main role="alert" className="mx-auto max-w-[34rem] space-y-4 px-5 py-16">
        <h1 className="text-[1.35rem]">This page couldn’t be shown</h1>
        <p>What you entered is saved. Reload the page to go on.</p>
        <Button kind="primary" onClick={() => location.reload()}>Reload</Button>
      </main>
    )
  }
}
