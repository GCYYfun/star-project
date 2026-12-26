import { mount } from 'svelte';
import VoicePositionDemo from '../../src/lib/showcase/VoicePositionDemo.svelte';
import MoodRecognitionDemo from '../../src/lib/showcase/MoodRecognitionDemo.svelte';
const target = document.querySelector('main');
mount(target.dataset.kind === 'mood' ? MoodRecognitionDemo : VoicePositionDemo, { target });
