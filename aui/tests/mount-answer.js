import { hydrate } from 'svelte';
import AnswerConsumer from './AnswerConsumer.svelte';

hydrate(AnswerConsumer, { target: document.querySelector('main') });
