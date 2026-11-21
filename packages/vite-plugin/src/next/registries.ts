/** @aiPurpose Reuse canonical definition, Hook and style registries in a Webpack client graph. */
import {createDefinitionRegistry} from '../definitions/virtual-source.js';
import {createHookSourceMapRegistry} from '../hooks/virtual-source.js';
import {createStyleHintRegistry} from '../styles/virtual-source.js';
const definitions = createDefinitionRegistry(), hooks = createHookSourceMapRegistry(), styles = createStyleHintRegistry();
export const definitionSource = {getSnapshot: definitions.getSnapshot, subscribe: definitions.subscribe};
export const registerDefinitionModule = definitions.register, removeDefinitionModule = definitions.remove;
export const registerHookSourceMap = hooks.register, getHookSourceMap = hooks.get;
export const registerStyleHintModule = styles.register, removeStyleHintModule = styles.remove;
export const styleHintSource = {getSnapshot: styles.getSnapshot, getStyleSourceHints: styles.getStyleSourceHints, getDiagnostics: styles.getDiagnostics, subscribe: styles.subscribe};
