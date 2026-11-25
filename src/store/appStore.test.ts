import { beforeEach, describe, expect, it } from 'vitest'
import { useAppStore } from './appStore'

describe('app store', () => {
  beforeEach(() => {
    useAppStore.setState({ destination: 'home', cameraMode: 'prescription', locale: 'en', voiceState: 'idle', typedMessage: '', showCameraResult: false })
  })

  it('keeps navigation within the three required destinations', () => {
    useAppStore.getState().setDestination('camera')
    expect(useAppStore.getState().destination).toBe('camera')
    useAppStore.getState().setDestination('profile')
    expect(useAppStore.getState().destination).toBe('profile')
  })

  it('resets a camera result when a mode changes', () => {
    useAppStore.getState().setShowCameraResult(true)
    useAppStore.getState().setCameraMode('lab')
    expect(useAppStore.getState().cameraMode).toBe('lab')
    expect(useAppStore.getState().showCameraResult).toBe(false)
  })

  it('opens the camera without a stale demo result on every visit', () => {
    useAppStore.getState().setCameraMode('food')
    useAppStore.getState().setShowCameraResult(true)
    useAppStore.getState().setDestination('camera')
    expect(useAppStore.getState().showCameraResult).toBe(false)
    expect(useAppStore.getState().cameraMode).toBe('food')
    useAppStore.getState().setDestination('home')
    useAppStore.getState().setShowCameraResult(true)
    useAppStore.getState().setDestination('camera')
    expect(useAppStore.getState().showCameraResult).toBe(false)
  })

  it('stores locale as UI preference only', () => {
    useAppStore.getState().setLocale('hi')
    expect(useAppStore.getState().locale).toBe('hi')
  })
})
