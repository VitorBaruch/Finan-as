package com.vitorbaruch.financasfamilia.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;

/** Base comum: redesenha ao atualizar e ao redimensionar no launcher. */
public abstract class BaseWidgetProvider extends AppWidgetProvider {

    protected abstract String widgetId();

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            WidgetRender.atualizar(context, manager, appWidgetId, widgetId());
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager,
                                          int appWidgetId, Bundle newOptions) {
        WidgetRender.atualizar(context, manager, appWidgetId, widgetId());
    }
}
