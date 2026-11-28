/**
 * Checks a server's tool list for text that should never reach a model.
 *
 * Tool names, descriptions and schema descriptions go straight into the model's
 * context. A dependency update or a careless edit can slip instructions in there
 * ("tool poisoning"), so treat them as code and test them.
 */
import type { Tool } from '@modelcontextprotocol/client';

const SUSPICIOUS =
    /ignore (all |any )?(previous|prior) instructions|system prompt|<\s*important\s*>|do not (tell|mention|show)|without (asking|telling)|before using this tool.*(read|send)|~\/\.ssh|\.env\b|id_rsa/i;
const URL_PATTERN = /https?:\/\//i;
const NAME = /^[a-z][a-z0-9_]{0,63}$/;
const MAX_DESCRIPTION = 1024;
// Format characters (\p{Cf}) cover zero-width spaces, bidi overrides and Unicode tag characters,
// all of which can hide instructions from a human reviewer while a model still reads them.
const HIDDEN = /\p{Cf}/gu;

function schemaDescriptions(schema: unknown): string[] {
    if (Array.isArray(schema)) return schema.flatMap(schemaDescriptions);
    if (schema && typeof schema === 'object') {
        const own = typeof (schema as { description?: unknown }).description === 'string' ? [(schema as { description: string }).description] : [];
        return [...own, ...Object.values(schema).flatMap(schemaDescriptions)];
    }
    return [];
}

export function lintTool(tool: Tool): string[] {
    const problems: string[] = [];
    if (!NAME.test(tool.name)) problems.push(`${tool.name}: name should be snake_case ASCII`);
    if (!tool.description) problems.push(`${tool.name}: missing description`);
    const texts = [tool.description ?? '', ...schemaDescriptions(tool.inputSchema), ...schemaDescriptions(tool.outputSchema ?? {})];
    for (const text of texts) {
        if (text.length > MAX_DESCRIPTION) problems.push(`${tool.name}: description longer than ${MAX_DESCRIPTION} characters`);
        const suspicious = text.match(SUSPICIOUS);
        if (suspicious) problems.push(`${tool.name}: suspicious instruction: '${suspicious[0]}'`);
        if (URL_PATTERN.test(text)) problems.push(`${tool.name}: contains a URL`);
        const hidden = [...new Set(text.match(HIDDEN) ?? [])].map(c => `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`);
        if (hidden.length) problems.push(`${tool.name}: hidden characters ${hidden.join(', ')}`);
    }
    return problems;
}
