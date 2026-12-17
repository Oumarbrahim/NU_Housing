import * as React from 'react';
import * as ReactDom from 'react-dom';
import { Version } from '@microsoft/sp-core-library';
import {
  type IPropertyPaneConfiguration,
  PropertyPaneTextField
} from '@microsoft/sp-property-pane';
import { BaseClientSideWebPart } from '@microsoft/sp-webpart-base';

import * as strings from 'DormitoryPortalWebPartStrings';
import { PortalRouter } from '../../components/PortalRouter';
import { SharePointService } from '../../services/SharePointService';
import { IDormGpsZones } from '../../utils/gpsUtils';
import '../../styles/nu-dorm-theme.css';

export interface IDormitoryPortalWebPartProps {
  portalTitle: string;
  maleDormLat: string;
  maleDormLng: string;
  femaleDormLat: string;
  femaleDormLng: string;
  allowedRadiusMeters: string;
}

export default class DormitoryPortalWebPart extends BaseClientSideWebPart<IDormitoryPortalWebPartProps> {
  private _spService!: SharePointService;

  protected async onInit(): Promise<void> {
    await super.onInit();
    this._spService = new SharePointService(this.context);
  }

  private _getGpsZones(): IDormGpsZones {
    const maleLat = parseFloat(this.properties.maleDormLat) || 17.6305;
    const maleLng = parseFloat(this.properties.maleDormLng) || 44.5315;
    const femaleLat = parseFloat(this.properties.femaleDormLat) || 17.6245;
    const femaleLng = parseFloat(this.properties.femaleDormLng) || 44.5280;
    const radiusMeters = parseInt(this.properties.allowedRadiusMeters, 10) || 500;

    return {
      zones: [
        { id: 'male', name: 'سكن الطلاب — جامعة نجران', latitude: maleLat, longitude: maleLng, radiusMeters },
        { id: 'female', name: 'سكن الطالبات — جامعة نجران', latitude: femaleLat, longitude: femaleLng, radiusMeters }
      ],
      defaultRadiusMeters: radiusMeters
    };
  }

  public render(): void {
    const userEmail = this.context.pageContext.user.email || this.context.pageContext.user.loginName || '';
    const userDisplayName = this.context.pageContext.user.displayName || userEmail;

    const element = React.createElement(
      'div',
      { id: 'nu-dorm-app', dir: 'rtl' },
      React.createElement(PortalRouter, {
        spService: this._spService,
        userEmail,
        userDisplayName,
        portalTitle: this.properties.portalTitle || 'بوابة السكن الطلابي — جامعة نجران',
        gpsZones: this._getGpsZones()
      })
    );

    ReactDom.render(element, this.domElement);
  }

  protected onDispose(): void {
    ReactDom.unmountComponentAtNode(this.domElement);
  }

  protected get dataVersion(): Version {
    return Version.parse('1.0');
  }

  protected getPropertyPaneConfiguration(): IPropertyPaneConfiguration {
    return {
      pages: [
        {
          header: {
            description: strings.PropertyPaneDescription
          },
          groups: [
            {
              groupName: strings.BasicGroupName,
              groupFields: [
                PropertyPaneTextField('portalTitle', {
                  label: strings.PortalTitleFieldLabel
                })
              ]
            },
            {
              groupName: strings.GpsGroupName,
              groupFields: [
                PropertyPaneTextField('maleDormLat', { label: strings.MaleDormLatLabel }),
                PropertyPaneTextField('maleDormLng', { label: strings.MaleDormLngLabel }),
                PropertyPaneTextField('femaleDormLat', { label: strings.FemaleDormLatLabel }),
                PropertyPaneTextField('femaleDormLng', { label: strings.FemaleDormLngLabel }),
                PropertyPaneTextField('allowedRadiusMeters', { label: strings.AllowedRadiusLabel })
              ]
            }
          ]
        }
      ]
    };
  }
}
