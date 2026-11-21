/** @aiPurpose Check the installed public Page, binding and SDK declarations as an external consumer. */
import type {ComponentProps} from 'react';
import Inspection from '@dancingai/inspection-page/react';
import {createInspectionServiceBinding} from '@dancingai/api/binding';
import {bundledWorkbenchDirectory} from '@dancingai/api/workbench/assets';
import {openFeedbackClient} from '@dancingai/api/feedback';

const page: ComponentProps<typeof Inspection> = {initiallyOpen: true};
const binding = createInspectionServiceBinding;
const assets: string = bundledWorkbenchDirectory();
const client = openFeedbackClient;
void [page, binding, assets, client];
