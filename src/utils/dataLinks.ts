import { ScopedVars, TypedVariableModel, VariableWithMultiSupport } from "@grafana/data";

const SEARCH_PARAM_REGEX = /(?<=var-)\w+(?=\=)/gm;

export function extractDashboardVariablesFromURL(url: string): string[] {
    const searchParams: string = url.substring(url.indexOf("?") === -1 ? 0 : url.indexOf("?") + 1);
    const dashboardVars: string[] = searchParams.match(SEARCH_PARAM_REGEX) ?? [];

    return dashboardVars;
}

export function dataLinkVariableIsMulti(variableName: string, variables: TypedVariableModel[]): boolean {
    // Extract variables from data link url
    for (let variable of variables) {
        if (variableName === variable.name) {
            if ((variable as VariableWithMultiSupport)?.multi === true) {
                return true;
            } else {
                return false;
            }
        }
    }

    return false;
}

export function createDataLinkURL(dataLinkTemplateURL: string, variableValues: ScopedVars[]): string {
    // loop and concatenate all the search parameters from the interpolated URLs to
    return ""
}
