import {getStore} from '@netlify/blobs';
import {createActivityHouseHandler} from '../../lib/activity-house/route.mjs';
export default async request=>createActivityHouseHandler(getStore({name:'hen-bea-companion-books',consistency:'strong'}))(request);
export const config={path:['/activity-books/:id','/activity-books/:id/*']};
