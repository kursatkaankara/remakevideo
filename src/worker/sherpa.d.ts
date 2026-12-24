declare module 'sherpa-onnx-node' {
  interface Audio {
    samples: Float32Array
    sampleRate: number
  }
  interface Stream {
    acceptWaveform(a: { sampleRate: number; samples: Float32Array }): void
  }
  const sherpa: {
    OfflineTts: new (config: object) => { sampleRate: number; numSpeakers: number; generate(request: object): Audio }
    OfflineRecognizer: new (config: object) => { createStream(): Stream; decode(s: Stream): void; getResult(s: Stream): { text: string } }
    Vad: new (config: object, bufferSeconds: number) => {
      acceptWaveform(samples: Float32Array): void
      isEmpty(): boolean
      front(enableExternalBuffer?: boolean): { start: number; samples: Float32Array }
      pop(): void
      flush(): void
    }
  }
  export default sherpa
}
