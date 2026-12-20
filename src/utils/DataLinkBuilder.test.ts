import { TypedVariableModel } from "@grafana/data";
import { dataLinkVariableIsMulti, extractDashboardVariablesFromURL } from "./DataLinkBuilder";

describe("dataLinks.extractDashboardVariablesFromURL", () => {
    test("URL without dashboard variables returns empty array", () => {
        const url = "https://example.org?v=123&f=true";
        const variables = extractDashboardVariablesFromURL(url);

        expect(variables.length).toBe(0);
    });

    test("Empty string returns empty array", () => {
        const url = "";
        const variables = extractDashboardVariablesFromURL(url);

        expect(variables.length).toBe(0);
    });

    test("URL without search parameters returns empty array", () => {
        const url = "https://example.org/var-/?";
        const variables = extractDashboardVariablesFromURL(url);

        expect(variables.length).toBe(0);
    });

    test("URL with 2 dashboard variables returns array with 2 items", () => {
        const url = "https://example.org?v=123&f=true&var-var1=123&var-var2=";
        const variables = extractDashboardVariablesFromURL(url);

        expect(variables.length).toBe(2);
    });

    test("URL with 2 dashboard variables and var sequence in URL path returns array with 2 items", () => {
        const url = "https://example.org/var-ssesa/?v=123&f=true&var-var1=123&var-var2=";
        const variables = extractDashboardVariablesFromURL(url);

        expect(variables.length).toBe(2);
    });
});

describe("dataLinks.dataLinkVariableIsMulti", () => {
    test("variable without multi select should return false", () => {
        const variables = [
            {
                "name": "var1",
                "multi": false
            }
        ];

        const res = dataLinkVariableIsMulti("var1", variables as TypedVariableModel[]);

        expect(res).toBe(false);
    });

    test("variable with multi select should return true", () => {
        const variables = [
            {
                "name": "var1",
                "multi": true
            }
        ];

        const res = dataLinkVariableIsMulti("var1", variables as TypedVariableModel[]);

        expect(res).toBe(true);
    });

    test("variable that cannot be found in the template variables array should return false", () => {
        const variables = [
            {
                "name": "var1",
                "multi": true
            }
        ];

        const res = dataLinkVariableIsMulti("notfound", variables as TypedVariableModel[]);

        expect(res).toBe(false);
    });
});
