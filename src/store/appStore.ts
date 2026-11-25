import { create } from 'zustand'
import type { Locale } from '../lib/i18n'

export type Destination = 'home' | 'camera' | 'profile'
export type CameraMode = 'prescription' | 'food' | 'lab'
export type VoiceState = 'idle' | 'listening' | 'processing' | 'ready'
export type DemoStep = 0 | 1 | 2 | 3 | 4

type AppState = {
  destination: Destination
  cameraMode: CameraMode
  locale: Locale
  voiceState: VoiceState
  typedMessage: string
  showCameraResult: boolean
  demoMode: boolean
  demoStep: DemoStep
  setDestination: (destination: Destination) => void
  setCameraMode: (cameraMode: CameraMode) => void
  setLocale: (locale: Locale) => void
  setVoiceState: (voiceState: VoiceState) => void
  setTypedMessage: (typedMessage: string) => void
  setShowCameraResult: (show: boolean) => void
  startDemo: () => void
  exitDemo: () => void
  setDemoStep: (step: DemoStep) => void
}

export const useAppStore = create<AppState>((set) => ({
  destination: 'home',
  cameraMode: 'prescription',
  locale: 'hi',
  voiceState: 'idle',
  typedMessage: '',
  showCameraResult: false,
  demoMode: import.meta.env.VITE_DEMO_MODE === 'true' || (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('demo') === '1'),
  demoStep: 0,
  setDestination: (destination) => set({ destination, showCameraResult: false }),
  setCameraMode: (cameraMode) => set({ cameraMode, showCameraResult: false }),
  setLocale: (locale) => set({ locale }),
  setVoiceState: (voiceState) => set({ voiceState }),
  setTypedMessage: (typedMessage) => set({ typedMessage }),
  setShowCameraResult: (showCameraResult) => set({ showCameraResult }),
  startDemo: () => set({ demoMode: true, demoStep: 0, destination: 'home', voiceState: 'idle', showCameraResult: false }),
  exitDemo: () => set({ demoMode: false, demoStep: 0, voiceState: 'idle', showCameraResult: false }),
  setDemoStep: (demoStep) => set({ demoStep }),
}))
