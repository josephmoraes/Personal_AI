const MAX_FACT_LENGTH = 180;

const SENSITIVE_DATA = /\b(?:senha|password|cpf|rg|cart[aã]o|cvv|token|chave\s+pix|api\s*key|c[oó]digo\s+de\s+verifica[cç][aã]o)\b/i;

const FACT_PATTERNS = [
    {
        category: "name",
        pattern: /^(?:o\s+)?meu nome (?:é|e) (.+)$/i,
        format: value => `Nome: ${value}.`
    },
    {
        category: "city",
        pattern: /^(?:eu\s+)?(?:moro|vivo) em (.+)$/i,
        format: value => `Mora em ${value}.`
    },
    {
        category: "work",
        pattern: /^(?:eu\s+)?trabalho (com|como|em|na|no) (.+)$/i,
        format: (value, match) => `Trabalha ${match[1]} ${value}.`
    },
    {
        category: "study",
        pattern: /^(?:eu\s+)?(?:estudo|curso) (.+)$/i,
        format: value => `Estuda ${value}.`
    },
    {
        category: "identity",
        pattern: /^(?:eu\s+)?sou (.+)$/i,
        format: value => `É ${value}.`
    },
    {
        category: "preference",
        pattern: /^(?:eu\s+)?prefiro (.+)$/i,
        format: value => `Prefere ${value}.`
    },
    {
        category: "interest",
        pattern: /^(?:eu\s+)?gosto (?:muito )?de (.+)$/i,
        format: value => `Gosta de ${value}.`
    },
    {
        category: "possession",
        pattern: /^(?:eu\s+)?tenho (.+)$/i,
        format: value => `Tem ${value}.`
    },
    {
        category: "birthday",
        pattern: /^(?:o\s+)?meu anivers[aá]rio (?:é|e) (.+)$/i,
        format: value => `Aniversário: ${value}.`
    },
    {
        category: "birthplace",
        pattern: /^(?:eu\s+)?nasci em (.+)$/i,
        format: value => `Nasceu em ${value}.`
    }
];

function cleanText(text) {
    return text
        .replace(/@\S+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/[.!?;,]+$/g, "")
        .trim();
}

function splitFactClauses(text) {
    return text.split(
        /[.!?;]+|\s+e\s+(?=(?:eu\s+)?(?:sou|moro|vivo|trabalho|estudo|curso|prefiro|gosto|tenho|nasci)\b)/i
    );
}

export function normalizeFact(fact) {
    return fact
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
}

export function extractFacts(text) {
    if (typeof text !== "string" || !text.trim()) {
        return [];
    }

    const facts = [];

    for (const rawClause of splitFactClauses(text)) {
        const clause = cleanText(rawClause);

        if (!clause || SENSITIVE_DATA.test(clause)) {
            continue;
        }

        for (const definition of FACT_PATTERNS) {
            const match = clause.match(definition.pattern);

            if (!match) {
                continue;
            }

            const value = cleanText(match.at(-1));

            if (value.length < 2) {
                break;
            }

            const fact = definition
                .format(value, match)
                .slice(0, MAX_FACT_LENGTH);

            facts.push({
                category: definition.category,
                fact
            });

            break;
        }
    }

    return facts.filter((item, index) =>
        facts.findIndex(candidate =>
            normalizeFact(candidate.fact) === normalizeFact(item.fact)
        ) === index
    );
}
