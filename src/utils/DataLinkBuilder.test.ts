import { TypedVariableModel } from "@grafana/data";
import { MultiSelectDataLinkBuilder } from "./DataLinkBuilder";

describe("MultiSelectDataLinkBuilder.extractDashboardVariablesFromURL", () => {
    test("URL without dashboard variables returns empty array", () => {
        const url = "https://example.org?v=123&f=true";
        const variables = MultiSelectDataLinkBuilder.extractDashboardVariablesFromURL(url);

        expect(variables.length).toBe(0);
    });

    test("Empty string returns empty array", () => {
        const url = "";
        const variables = MultiSelectDataLinkBuilder.extractDashboardVariablesFromURL(url);

        expect(variables.length).toBe(0);
    });

    test("URL without search parameters returns empty array", () => {
        const url = "https://example.org/var-/?";
        const variables = MultiSelectDataLinkBuilder.extractDashboardVariablesFromURL(url);

        expect(variables.length).toBe(0);
    });

    test("URL with 2 dashboard variables returns array with 2 items", () => {
        const url = "https://example.org?v=123&f=true&var-var1=123&var-var2=";
        const variables = MultiSelectDataLinkBuilder.extractDashboardVariablesFromURL(url);

        expect(variables.length).toBe(2);
    });

    test("URL with 2 dashboard variables and var sequence in URL path returns array with 2 items", () => {
        const url = "https://example.org/var-ssesa/?v=123&f=true&var-var1=123&var-var2=";
        const variables = MultiSelectDataLinkBuilder.extractDashboardVariablesFromURL(url);

        expect(variables.length).toBe(2);
    });
});

describe("MultiSelectDataLinkBuilder.dataLinkVariableIsMulti", () => {
    test("variable without multi select should return false", () => {
        const variables = [
            {
                "name": "var1",
                "multi": false
            }
        ];

        const res = MultiSelectDataLinkBuilder.dataLinkVariableIsMulti("var1", variables as TypedVariableModel[]);

        expect(res).toBe(false);
    });

    test("variable with multi select should return true", () => {
        const variables = [
            {
                "name": "var1",
                "multi": true
            }
        ];

        const res = MultiSelectDataLinkBuilder.dataLinkVariableIsMulti("var1", variables as TypedVariableModel[]);

        expect(res).toBe(true);
    });

    test("variable that cannot be found in the template variables array should return false", () => {
        const variables = [
            {
                "name": "var1",
                "multi": true
            }
        ];

        const res = MultiSelectDataLinkBuilder.dataLinkVariableIsMulti("notfound", variables as TypedVariableModel[]);

        expect(res).toBe(false);
    });
});

describe("MultiSelectDataLinkBuilder.buildDataLinkURL", () => {
    test("If renderedDataLinkURL does not contain any variables the URL should be returned unchanged", () => {
        const variables = [
            {
                "name": "var1",
                "multi": true
            }
        ];
        const url = new URL("https://example.org/var-ssesa/?v=123&f=true&var-varX=123&var-varY=");

        const dlb = new MultiSelectDataLinkBuilder(variables as TypedVariableModel[]);
        const url_built = dlb.buildDataLinkURL(url);

        expect(url_built.toString()).toBe(url.toString());

    });

    test("If variables only contain single-select variables the URL should be returned unchanged", () => {
        const variables = [
            {
                "name": "var1",
                "multi": false
            }
        ];
        const url = new URL("https://example.org/var-ssesa/?v=123&f=true&var-var1=123&var-varY=2");

        const dlb = new MultiSelectDataLinkBuilder(variables as TypedVariableModel[]);
        const url_built = dlb.buildDataLinkURL(url);

        expect(url_built.toString()).toBe(url.toString());

    });

    test("If combination of variabel-value is already in the variables array this combination should be removed from the URL", () => {
        const variables = [
            {
                "name": "var1",
                "multi": true,
                "options": [
                    {
                        "selected": true,
                        "value": 123
                    }
                ]
            }
        ];
        const url = new URL("https://example.org/var-ssesa/?v=123&f=true&var-var1=123&var-varY=2");

        const dlb = new MultiSelectDataLinkBuilder((variables as unknown) as TypedVariableModel[]);
        const url_built = dlb.buildDataLinkURL(url);

        expect(url_built.searchParams.has("var-var1", "123")).toBe(false);

    });

    test("Multi-select variable should be appended to URL", () => {
        const variables = [
            {
                "name": "var1",
                "multi": true,
                "options": [
                    {
                        "selected": true,
                        "value": 123
                    }
                ]
            },
            {
                "name": "varY",
                "multi": true,
                "options": [
                    {
                        "selected": true,
                        "value": 123
                    }
                ]
            }
        ];
        const url = new URL("https://example.org/var-ssesa/?v=123&f=true&var-var1=123&var-varY=2");

        const dlb = new MultiSelectDataLinkBuilder((variables as unknown) as TypedVariableModel[]);
        const url_built = dlb.buildDataLinkURL(url);

        expect(url_built.searchParams.has("var-varY", "2")).toBe(true);
        expect(url_built.searchParams.has("var-varY", "123")).toBe(true);

    });
});
