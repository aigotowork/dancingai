/** @aiPurpose Expose the governance workbench's scoped presentation contracts without domain or preview dependencies. */
import './styles.css';
export { Icon } from './Icon.js';
export { Button, TextField, TextArea, SelectField, Link, Disclosure, type ButtonProps, type TextFieldProps, type TextAreaProps, type SelectFieldProps } from './controls.js';
export { AppFrame, WorkspaceFrame, WorkbenchRoot, type AppFrameProps, type WorkspaceFrameProps, type WorkspacePane } from './frames.js';
export { ObjectHeader, ObjectList, ObjectRow, Section, StatusBadge, Notice, RelationList, MaterialList, PathText, Reading, type ObjectHeaderProps, type ObjectRowProps, type RelationItem, type MaterialItem, type Tone } from './patterns.js';
