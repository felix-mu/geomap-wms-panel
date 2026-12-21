import { TypedVariableModel, VariableWithMultiSupport } from "@grafana/data";

export class MultiSelectDataLinkBuilder {
    static SEARCH_PARAM_REGEX = /(?<=var-)\w+(?=\=)/gm;

    static extractDashboardVariablesFromURL(url: string): string[] {
        const searchParams: string = url.substring(url.indexOf("?") === -1 ? 0 : url.indexOf("?") + 1);
        const dashboardVars: string[] = searchParams.match(MultiSelectDataLinkBuilder.SEARCH_PARAM_REGEX) ?? [];

        return dashboardVars;
    }


    static dataLinkVariableIsMulti(variableName: string, variables: TypedVariableModel[]): boolean {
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

    protected variables: TypedVariableModel[];

    constructor(variables: TypedVariableModel[]){
        this.variables = variables;
    }

    buildDataLinkURL(renderedDataLinkURL: URL): URL {
        // For each currently selected variables append the variable as search parameter if this.replace is true (shift key is pressed)
        // Only append if the variable supports multi-select => variable.multi === true
        // If a variable does not support multi-select it is already updated by calling the replaceVariables function, so do nothing
        for (let variable of this.variables) {
            // Skip the variable if it is not used in the data link url
            if (!renderedDataLinkURL.searchParams.has(`var-${variable.name}`)) {
                continue;
            }

            if (MultiSelectDataLinkBuilder.dataLinkVariableIsMulti(variable.name, this.variables) === true) {
                let searchParameter = "";
                (variable as VariableWithMultiSupport).options.forEach((el) => {
                    if (el.selected) {
                        // Check if the variable-value combination is already as search parameter in the renderedDataLinkURL, which means that the 
                        // same feature was clicked twice while pressing the shift key which should de-select the feature, i.e. it should be removed
                        // from the URL search parameters
                        if (renderedDataLinkURL.searchParams.has(`var-${variable.name}`, el.value.toString())) {
                            const params = new URLSearchParams(renderedDataLinkURL.search);
                            params.delete(`var-${variable.name}`, el.value.toString());

                            renderedDataLinkURL.search = "?" + params.toString();
                            return;
                        }

                        searchParameter += `&var-${variable.name}=${el.value}`;
                    }
                });
                renderedDataLinkURL.search += searchParameter;
            }
        }

        return renderedDataLinkURL;
    }

}
